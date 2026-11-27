"""Random Forest weather-risk (EXPERIMENTAL) for the dashboard.

The deployed model (Model/era5_rf_model.pkl) is the "RF F_tanpa_musim" candidate from
train_model/weather_risk_era5_simple_model.ipynb: rain 1/3/7 d, soil moisture 7 d, temperature
and relative humidity, with NO season feature. Levels come from an alarm budget
(HIGH = top 5 % of days, MEDIUM = top 15 %). Features are computed the same way as in
training, so keep both in sync:

  * hourly -> daily: rain = sum, soil/temp/rh = mean (local time, Asia/Kuala_Lumpur)
  * r1d/r3d/r7d = rolling rain sums; soil_7d = rolling 7-day mean of daily soil
  * those four = max over day D-1 and D; temp and rh = mean over day D-1 and D
  * sin_doy/cos_doy are still produced but only used by models whose feature list contains them
"""
from pathlib import Path
import joblib
import numpy as np
import pandas as pd

MODEL_PATH = Path(__file__).resolve().parent / 'Model' / 'era5_rf_model.pkl'
MIN_HOURS_PER_DAY = 20          # a day with fewer valid hours is treated as missing

_bundle = None

def bundle():
    global _bundle
    if _bundle is None:
        _bundle = joblib.load(MODEL_PATH)
    return _bundle


def feature_table(hourly: pd.DataFrame) -> tuple[pd.DataFrame, pd.Series]:
    """hourly: index = local hourly timestamps, columns rain, temp, rh, soil.
    Returns (table of model inputs per day, daily rain sum)."""
    hourly = hourly.sort_index()
    hourly = hourly[~hourly.index.duplicated()]
    g = hourly.resample('D')
    n_ok = g.count()
    daily = pd.DataFrame({
        'rain': g['rain'].sum(min_count=1), 'soil': g['soil'].mean(),
        'temp': g['temp'].mean(), 'rh': g['rh'].mean(),
    }).asfreq('D')
    for c in ['rain', 'soil', 'temp', 'rh']:
        daily.loc[n_ok[c].reindex(daily.index).fillna(0) < MIN_HOURS_PER_DAY, c] = np.nan

    F = pd.DataFrame({f'r{n}d': daily['rain'].rolling(n, min_periods=n).sum() for n in (1, 3, 7)})
    F['soil_7d'] = daily['soil'].rolling(7, min_periods=7).mean()
    F = F.rolling(2, min_periods=2).max()
    W = daily[['temp', 'rh']].rolling(2, min_periods=2).mean()
    return F.join(W), daily['rain']


def features_for(table: pd.DataFrame, target_date) -> dict | None:
    target = pd.Timestamp(target_date).normalize()
    if target not in table.index:
        return None
    r = table.loc[target]
    if r.isna().any():
        return None
    doy = target.dayofyear
    out = {k: float(r[k]) for k in ['r1d', 'r3d', 'r7d', 'soil_7d', 'temp', 'rh']}
    out['sin_doy'] = float(np.sin(2 * np.pi * doy / 365.25))
    out['cos_doy'] = float(np.cos(2 * np.pi * doy / 365.25))
    return out


def build_features(hourly: pd.DataFrame, target_date) -> dict | None:
    return features_for(feature_table(hourly)[0], target_date)


def predict_level(feats: dict) -> dict:
    b = bundle()
    X = pd.DataFrame([feats])[b['features']].copy()
    for f in b['log1p_features']:
        X[f] = np.log1p(X[f])
    score = float(b['model'].predict_proba(X)[0, 1])
    level = 'HIGH' if score >= b['cut_high'] else 'MEDIUM' if score >= b['cut_medium'] else 'LOW'
    return {'score': round(score, 4), 'level': level}
