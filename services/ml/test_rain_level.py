"""Run: python -m unittest test_rain_level"""
import unittest
import numpy as np
import pandas as pd
import rain_level as rl

NOW = '2026-06-10T13:40'                  # the step in use is 12:00


def site(past_mm=0.05, forecast_mm=0.05, spike=None, until='2026-06-15 23:00'):
    t = pd.date_range('2026-05-05', until, freq='h')
    rain = pd.Series(np.where(t > '2026-06-10T12:00', forecast_mm, past_mm), t)
    for hour, mm in (spike or {}).items():
        rain[pd.Timestamp(hour)] = mm
    time = [f'{x:%Y-%m-%dT%H:00}' for x in t]
    fc = {'time': time, **{f'{rl.P}_previous_day{k}': rain.tolist() for k in (1, 2)}}
    return {'region': 'Cameron Highlands', 'past': {'time': time, rl.P: rain.tolist()}, 'fc': fc}


def level(now=NOW, **k):
    return rl.levels({'BRCH': site(**k)}, now)['sites']['BRCH']


class RainLevel(unittest.TestCase):
    def test_uses_the_last_full_2_hour_step_and_returns_24_hours_of_steps(self):
        self.assertEqual(rl.levels({'BRCH': site()}, NOW)['at'], '2026-06-10T12:00')
        self.assertEqual(rl.levels({'BRCH': site()}, '2026-06-10T11:10')['at'], '2026-06-10T10:00')
        steps = level()['steps']
        self.assertEqual((len(steps), steps[0]['t'], steps[-1]['t']), (13, '2026-06-09T12:00', '2026-06-10T12:00'))
        self.assertEqual(steps[-1]['level'], level()['level'])

    def test_dry_is_low_and_soaked_with_heavy_forecast_is_high(self):
        self.assertEqual(level(past_mm=0.0, forecast_mm=0.0)['level'], 'LOW')
        self.assertEqual(level(past_mm=0.8, forecast_mm=3.0)['level'], 'HIGH')

    def test_more_rain_never_lowers_the_score_or_level(self):
        for key in ('past_mm', 'forecast_mm'):
            got = [level(**{key: v}) for v in (0.0, 0.1, 0.3, 0.6, 1.0, 2.0, 5.0)]
            self.assertTrue(np.all(np.diff([g['score'] for g in got]) >= -1e-9), key)
            self.assertTrue(np.all(np.diff([rl.LEVELS.index(g['level']) for g in got]) >= 0), key)

    def test_extreme_rain_counts_for_24_hours_then_the_level_falls_4_hours_later(self):
        spike = {'2026-06-09T13:00': 40.0}                      # leaves the 24-hour window at 13:00 the next day
        at = lambda hour: level(now=f'2026-06-10T{hour}', past_mm=0.0, forecast_mm=0.0, spike=spike)
        self.assertEqual((at('12:30')['fell'], at('12:30')['level']), (True, 'MEDIUM'))
        self.assertEqual((at('14:30')['fell'], at('14:30')['level'], at('14:30')['holding']), (False, 'MEDIUM', True))
        self.assertEqual(at('16:30')['level'], 'LOW')

    def test_missing_rain_gives_no_level(self):
        self.assertFalse(level(spike={'2026-06-05T03:00': None})['ok'])

    def test_old_rain_counts_half_after_3_days(self):
        rain = pd.Series(0.0, pd.date_range('2026-01-01', periods=900, freq='h'))
        rain.iloc[800] = 40.0
        f = rl.faded(rain, 3)
        self.assertAlmostEqual(f.iloc[800], 40.0)
        self.assertAlmostEqual(f.iloc[872], 20.0)

    def test_wet_past_alone_is_not_high(self):
        r = level(past_mm=0.8, forecast_mm=0.0)
        self.assertEqual((r['fell'], r['ground'], r['level']), (False, 2, 'MEDIUM'))

    def test_extreme_rain_that_eased_is_medium_until_it_rains_again(self):
        wet = {f'2026-06-{d:02d}T{h:02d}:00': 2.0 for d in (7, 8, 9) for h in range(24)}
        over = level(past_mm=0.0, forecast_mm=0.0, spike=wet)                                   # 24 mm since noon yesterday, dry since midnight
        self.assertEqual((over['fell'], over['eased'], over['level']), (True, True, 'MEDIUM'))
        again = level(past_mm=0.0, forecast_mm=0.0, spike={**wet, '2026-06-10T11:00': 6.0})
        self.assertEqual((again['eased'], again['level']), (False, 'HIGH'))

    def test_days_ahead_follow_the_forecast(self):
        dry = level(past_mm=0.0, forecast_mm=0.0)['outlook']
        self.assertEqual([(d['date'], d['level']) for d in dry], [(f'2026-06-{k}', 'LOW') for k in (11, 12, 13, 14)])
        storm = {f'2026-06-13T{h:02d}:00': 5.0 for h in range(24)}
        got = level(past_mm=0.0, forecast_mm=0.0, spike=storm)
        self.assertEqual(got['level'], 'LOW')                                                   # a storm days ahead does not change the level now
        self.assertEqual([got['outlook'][0]['level'], got['outlook'][2]['level']], ['LOW', 'HIGH'])

    def test_days_beyond_the_forecast_have_no_level(self):
        self.assertEqual([d['level'] for d in level(past_mm=0.0, forecast_mm=0.0, until='2026-06-12 23:00')['outlook']], ['LOW', None, None, None])

    def test_flat_site_stops_at_medium(self):
        r = rl.levels({'ROMP': {**site(past_mm=2.0, forecast_mm=5.0), 'region': 'Pahang'}}, NOW)['sites']['ROMP']
        self.assertEqual((r['level'], r['capped']), ('MEDIUM', True))
        self.assertNotIn('HIGH', [s['level'] for s in r['steps']])

    def test_unknown_site_gets_no_level(self):
        self.assertEqual(rl.levels({'NEW1': site()}, NOW)['sites'], {'NEW1': {'ok': False}})


if __name__ == '__main__':
    unittest.main()
