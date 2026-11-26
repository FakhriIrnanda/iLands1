from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import List, Optional
import sys
from pathlib import Path
import joblib, numpy as np, pandas as pd
sys.path.insert(0, str(Path(__file__).resolve().parent))   # import works from any working directory
import weather_rf

app = FastAPI()
reg = joblib.load(Path(__file__).resolve().parent / 'Model' / 'model_regressor.pkl')

FEATURES = ['e_mm','n_mm','u_mm','sig_e','sig_n','sig_u',
            'zscore_e','zscore_n','zscore_u','h_vel_mmday']

ANOMALY_THRESHOLD = 2.0

class SensorReading(BaseModel):
    e_mm: float
    n_mm: float
    u_mm: float
    sig_e: float = 1.5
    sig_n: float = 1.5
    sig_u: float = 6.0
    zscore_e: float = 0.0
    zscore_n: float = 0.0
    zscore_u: float = 0.0
    h_vel_mmday: float = 0.0

def detect_anomaly(zscore_e: float, zscore_n: float, zscore_u: float) -> dict:
    axes = {
        'e': abs(zscore_e) > ANOMALY_THRESHOLD,
        'n': abs(zscore_n) > ANOMALY_THRESHOLD,
        'u': abs(zscore_u) > ANOMALY_THRESHOLD,
    }
    triggered = [ax for ax, flag in axes.items() if flag]
    return {
        'anomaly': len(triggered) > 0,
        'anomaly_axes': triggered,
        'anomaly_scores': {
            'zscore_e': round(zscore_e, 3),
            'zscore_n': round(zscore_n, 3),
            'zscore_u': round(zscore_u, 3),
        }
    }

def score_to_level(score: float) -> str:
    if score >= 60: return 'HIGH'
    if score >= 20: return 'MEDIUM'
    return 'LOW'

def generate_narrative(level: str, score: float, h_vel: float) -> dict:
    import random

    if level == 'HIGH':
        narratives = [
            f'Critical slope displacement detected — velocity of {h_vel:.3f} mm/day with risk score {score:.1f}/100 indicates imminent failure risk.',
            f'Slope integrity is severely compromised. Horizontal velocity has reached {h_vel:.3f} mm/day, pushing risk score to {score:.1f}/100.',
            f'Active slope movement at {h_vel:.3f} mm/day exceeds danger threshold. Risk score {score:.1f}/100 warrants immediate emergency response.',
        ]
        action_sets = [
            ['Initiate evacuation of at-risk zones immediately', 'Activate emergency response team', 'Increase monitoring to real-time intervals'],
            ['Issue evacuation order for downstream communities', 'Notify NADMA and local disaster management authority', 'Deploy field team for visual confirmation'],
            ['Close all access roads near slope immediately', 'Alert emergency response team on standby', 'Conduct hourly sensor checks until risk subsides'],
        ]
        verdict = 'DANGER'

    elif level == 'MEDIUM':
        narratives = [
            f'Elevated slope movement observed at {h_vel:.3f} mm/day. Risk score of {score:.1f}/100 suggests developing instability — closer monitoring warranted.',
            f'Slope displacement is trending upward with velocity {h_vel:.3f} mm/day and risk score {score:.1f}/100. Conditions may deteriorate without intervention.',
            f'Moderate risk conditions detected. Horizontal velocity of {h_vel:.3f} mm/day and score {score:.1f}/100 indicate the slope is entering a cautionary phase.',
        ]
        action_sets = [
            ['Increase monitoring frequency to twice daily', 'Inspect slope drainage and surface cracks', 'Brief field team for potential rapid deployment'],
            ['Schedule urgent site inspection within 24 hours', 'Review recent rainfall correlation with movement data', 'Update stakeholders on elevated risk status'],
            ['Activate watch protocol and alert standby team', 'Check sensor calibration and data continuity', 'Prepare contingency plan for escalation to HIGH'],
        ]
        verdict = 'CAUTION'

    else:
        narratives = [
            f'Slope conditions are stable. Horizontal velocity of {h_vel:.3f} mm/day and risk score {score:.1f}/100 are within normal seasonal parameters.',
            f'No significant displacement detected. Velocity at {h_vel:.3f} mm/day and risk score {score:.1f}/100 indicate a stable geotechnical state.',
            f'Monitoring data shows no anomalies. Risk score {score:.1f}/100 with velocity {h_vel:.3f} mm/day remains well below caution threshold.',
        ]
        action_sets = [
            ['Continue standard monitoring schedule', 'Review weekly trend summary at next reporting cycle', 'No immediate field action required'],
            ['Maintain current monitoring cadence', 'Log data for seasonal baseline comparison', 'No escalation required at this time'],
            ['Proceed with routine data quality checks', 'Archive current readings for trend analysis', 'No immediate action required'],
        ]
        verdict = 'STABLE'

    idx = random.randint(0, len(narratives) - 1)
    return {
        'verdict':   verdict,
        'narrative': narratives[idx],
        'actions':   action_sets[idx],
    }

@app.post('/predict')
def predict(reading: SensorReading):
    X = pd.DataFrame([[getattr(reading, f) for f in FEATURES]], columns=FEATURES)
    score = float(np.clip(reg.predict(X)[0], 0, 100))
    level = score_to_level(score)
    narrative = generate_narrative(level, score, reading.h_vel_mmday)
    anomaly = detect_anomaly(reading.zscore_e, reading.zscore_n, reading.zscore_u)
    return {
        'risk_score': round(score, 1),
        'risk_level': level,
        **narrative,
        **anomaly,
    }

class WeatherRiskIn(BaseModel):
    # hourly series in LOCAL time (Asia/Kuala_Lumpur): ~8 past days + forecast days
    times: List[str]                       # 'YYYY-MM-DDTHH:00'
    rain: List[Optional[float]]            # mm / h
    temp: List[Optional[float]]            # deg C
    rh: List[Optional[float]]              # %
    soil: List[Optional[float]]            # m3/m3 (0-7 cm)
    target_dates: List[str]                # 'YYYY-MM-DD', one risk result per date

@app.post('/weather-risk')
def weather_risk(inp: WeatherRiskIn):
    """EXPERIMENTAL weather risk model (LOW/MEDIUM/HIGH) per day."""
    n = len(inp.times)
    if not (len(inp.rain) == len(inp.temp) == len(inp.rh) == len(inp.soil) == n):
        raise HTTPException(422, 'series must have equal length')
    hourly = pd.DataFrame({'rain': inp.rain, 'temp': inp.temp, 'rh': inp.rh, 'soil': inp.soil},
                          index=pd.to_datetime(inp.times)).astype(float)
    table, rain_day = weather_rf.feature_table(hourly)
    days = []
    for d in inp.target_dates:
        feats = weather_rf.features_for(table, d)
        if feats is None:
            days.append({'date': d, 'ok': False})
            continue
        rd = rain_day.get(pd.Timestamp(d).normalize())
        days.append({'date': d, 'ok': True, **weather_rf.predict_level(feats),
                     'rain_day': None if rd is None or pd.isna(rd) else round(float(rd), 1),
                     'features': {k: round(v, 3) for k, v in feats.items()}})
    return {'days': days, 'model': 'Weather risk model (experimental)'}

@app.get('/health')
def health():
    return {'ok': True}
