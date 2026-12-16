"""Unit fixtures only: no network queries or synthetic production records."""
import zipfile
from apex.archive import snapshots
from apex.models import cross_race


def test_bulk_race_join_and_missing_measurements(tmp_path):
    path = tmp_path / "race-data.zip"
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("data/races.csv", "raceId,year,round\n1,2023,7\n2,2023,8\n")
        z.writestr("data/drivers.csv", "driverId,code\n100,VER\n101,HAM\n")
        z.writestr("data/lap_times.csv", "raceId,driverId,lap,position,milliseconds\n1,100,1,1,80000\n1,100,2,1,79000\n1,100,4,1,77000\n2,100,1,1,70000\n")
        z.writestr("data/pit_stops.csv", "raceId,driverId,lap,milliseconds\n1,100,2,22000\n")
    history = [dict(year=2023, rnd=7, name="Spanish Grand Prix", rows=[
        dict(code="VER", name="Max Verstappen", team="Red Bull", p=1),
        dict(code="HAM", name="Lewis Hamilton", team="Mercedes", p=2)])]
    race, = snapshots(path, history)
    ver, ham = race["drivers"]
    assert not ham["laps"]  # DNS/no timing is not filled with fictional laps
    a,b,c = ver["laps"]
    assert a["time"] == 80 and b["end"] == 159 and c["end"] is None
    assert b["pitStop"] and b["pitDuration"] == 22
    assert a["compound"] == "UNKNOWN" and a["sectors"] == [None]*3
    assert a["status"] == "" and a["tr"] is None


def test_grouped_model_reserves_whole_races():
    sessions = {}
    for race, pace in [("race-a", 80), ("race-b", 90), ("race-c", 100)]:
        sessions[race] = {"drivers": [{"laps": [
            dict(n=i, time=pace+i/100, p=1, pit=None) for i in range(1,61)]}]}
    data = cross_race(sessions)
    assert set(data) == set(sessions)
    for report in data.values():
        assert report["validation"] == "grouped-race"
        assert report["train"] == 118
        assert report["test"] == 59
        assert len(report["actual"]) == 59
        assert len(report["scores"]) == 3
