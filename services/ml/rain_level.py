"""Rain-based landslide risk level (EXPERIMENTAL), recomputed every 2 hours: the level the dashboard shows.
Chance of extreme rain in the next 24 hours x how much rain has already fallen, where old rain fades (half after 3 days).
HIGH needs a large chance, or extreme rain in the last 24 hours that is still going on (see `eased`); flat sites stop at MEDIUM.
A level rises at once and falls only after 4 hours of lower steps.

Model/ecmwf_rain_3h.json (fitted on 3-hourly rows; its inputs are rolling sums, so it applies at any hour) is written by train_model/ecmwf_train.py, which imports this file, so training and service use the same inputs.
All weather is ECMWF IFS through Open-Meteo: 9 km rain (`past`) and 25 km forecasts made one and two days before (`fc`).
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd

MODEL_PATH = Path(__file__).resolve().parent / 'Model' / 'ecmwf_rain_3h.json'
STEP, FRESH = 2, 17                       # hours between levels; hours ahead covered by the forecast made one day earlier
HOLD = 4 // STEP                          # a level is the highest of this many steps, so it falls 4 hours after its cause is gone
HISTORY = 24 // STEP                      # earlier steps returned with the current one (24 hours)
DAYS_AHEAD = 4                            # days after today with an estimated level
LEVELS = ['LOW', 'MEDIUM', 'HIGH']
P = 'precipitation'

_model = None


def model():
    global _model
    if _model is None:
        _model = json.loads(MODEL_PATH.read_text())
    return _model


def _frame(series: dict) -> pd.DataFrame:
    d = pd.DataFrame({k: v for k, v in series.items() if k != 'time'}, index=pd.to_datetime(series['time'])).astype(float)
    d = d[~d.index.duplicated()].sort_index()
    return d.reindex(pd.date_range(d.index[0], d.index[-1], freq='h'))        # a missing hour stays visible as empty


def _back(s, n):
    return s.rolling(n, min_periods=n).sum()


def _ahead(s, a, b):
    """Over hours t+a .. t+b. Open-Meteo rain at hour h fell in the hour before h, so rain up to t includes hour t."""
    return _back(s, b - a + 1).shift(-b)


def faded(rain: pd.Series, half_life_days: float) -> pd.Series:
    """Rain of the last 30 days, each hour counting less the older it is. Empty when an hour is missing."""
    w = .5 ** (np.arange(720) / (24 * half_life_days))
    return pd.Series(np.convolve(rain.fillna(0), w)[:len(rain)], rain.index).where(_back(rain, 720).notna())


def steps_table(past: dict, fc: dict, times: pd.DatetimeIndex) -> pd.DataFrame:
    """Model inputs of one site at each time. Training uses this same function."""
    h = _frame(past)[P]
    f = _frame(fc).reindex(h.index)
    p1, p2 = f[f'{P}_previous_day1'], f[f'{P}_previous_day2']
    return pd.DataFrame({'r6j': _back(h, 6), 'r24j': _back(h, 24), 'r7d': _back(h, 168), 'r30d': _back(h, 720),
                         'prakiraan': _ahead(p1, 1, FRESH) + _ahead(p2, FRESH + 1, 24)}).reindex(times)


def _table(v: dict, times: pd.DatetimeIndex, future: pd.DatetimeIndex) -> pd.DataFrame:
    """Inputs up to now, then for the steps ahead. Ahead, `past` holds the newest forecast, which also stands in for the forecast input."""
    x = steps_table(v['past'], v['fc'], times.append(future))
    x.loc[future, 'prakiraan'] = _ahead(_frame(v['past'])[P], 1, 24).reindex(future)
    return x


def _outlook(held: pd.Series, today: pd.Timestamp) -> list:
    """Highest estimated level of each day ahead; no level when more than a quarter of its steps are missing.
    Much weaker than the level for now: in tests about half of the HIGH days one and two days ahead were not announced."""
    days = [(d, held[held.index.normalize() == d].dropna()) for d in (today + pd.Timedelta(days=k) for k in range(1, DAYS_AHEAD + 1))]
    return [{'date': f'{d:%Y-%m-%d}', 'level': LEVELS[int(v.max())] if len(v) >= 18 // STEP else None} for d, v in days]


def levels(sites: dict, now: str) -> dict:
    """sites: {id: {region, past: {time, precipitation}, fc: {time, ...}}}; now: local 'YYYY-MM-DDTHH:MM'."""
    m = model()
    at = pd.Timestamp(now).floor(f'{STEP}h')
    times = pd.date_range(end=at, periods=HISTORY + HOLD, freq=f'{STEP}h')    # the extra steps are what the first returned level may still hold
    future = pd.date_range(at + pd.Timedelta(hours=STEP), at.normalize() + pd.Timedelta(days=DAYS_AHEAD + 1), freq=f'{STEP}h', inclusive='left')
    known = {s: v for s, v in sites.items() if s in m['extreme_rain_mm']}
    out = {s: {'ok': False} for s in sites}
    if not known:
        return {'at': f'{at:%Y-%m-%dT%H:%M}', 'sites': out}
    X = pd.concat({s: _table(v, times, future) for s, v in known.items()}, names=['site', 't'])
    region = X.index.get_level_values('site').map(lambda s: known[s]['region'].split()[0])
    X['prakiraan_daerah_mean'] = X.groupby([region, X.index.get_level_values('t')])['prakiraan'].transform('mean')
    z = (X[m['inputs']].to_numpy() - np.array(m['mean'])) / np.array(m['sd']) @ np.array(m['coef']) + m['intercept']
    X['score'] = 1 / (1 + np.exp(-z))                                          # empty when any rain input is missing

    for s in known:
        x, extreme = X.loc[s], m['extreme_rain_mm'][s]
        fade, (wet_from, very_from) = faded(_frame(known[s]['past'])[P], m['half_life_days']).reindex(x.index), m['faded_mm'][s]
        fell = x['r24j'] >= extreme
        ahead = (x['score'] >= m['chance_medium'][s]).astype(int) + (x['score'] >= m['chance_high'][s]).astype(int)
        chance = ahead.where(~fell, 2)
        eased = fell & (ahead < 2) & (x['r6j'] < extreme * m['eased_below'])     # the extreme rain is over and no more is likely
        wet = ((fade >= wet_from).astype(int) + (fade >= very_from).astype(int)).set_axis(x.index)
        raw = pd.Series(np.array(m['matrix'])[wet, chance], x.index).where(x['score'].notna())
        raw = raw.where(~eased, raw.clip(upper=1))                             # wet ground alone: MEDIUM, never lower because of this
        held = raw.rolling(HOLD, min_periods=1).max().where(raw.notna())
        if np.isnan(held[at]):
            continue
        slope = m['slope_deg'][s]                                              # steep ground within 300 m
        flat = slope < m['flat_below_deg']
        capped = flat and held[at] == 2
        if flat:
            raw, held = raw.clip(upper=1), held.clip(upper=1)
        r = x.loc[at]
        out[s] = {'ok': True, 'level': LEVELS[int(held[at])], 'holding': bool(held[at] > raw[at]),
                  'chance': int(chance[at]), 'ground': int(wet[at]), 'fell': bool(fell[at]), 'eased': bool(eased[at]), 'score': round(float(r['score']), 4),
                  'r6h': round(float(r['r6j']), 1), 'r24h': round(float(r['r24j']), 1), 'r7d': round(float(r['r7d']), 1), 'r30d': round(float(r['r30d']), 1),
                  'forecast': round(float(r['prakiraan_daerah_mean']), 1), 'extreme': extreme, 'faded': round(float(fade[at]), 1), 'wet': m['faded_mm'][s], 'slope': slope, 'capped': bool(capped),
                  'steps': [{'t': f'{t:%Y-%m-%dT%H:%M}', 'level': None if np.isnan(v) else LEVELS[int(v)]} for t, v in held[times[HOLD - 1:]].items()],
                  'outlook': _outlook(held, at.normalize())}
    return {'at': f'{at:%Y-%m-%dT%H:%M}', 'sites': out}
