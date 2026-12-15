"""Within-race forward validation. The cutoff applies to label availability."""
import json
import sqlite3
import numpy as np
from sklearn.ensemble import RandomForestRegressor, RandomForestClassifier
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.metrics import mean_absolute_error, brier_score_loss
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from apex.ingest import save, DB

FEATURES = ["Previous time", "Tyre age", "Race lap", "Position", "Soft", "Medium", "Hard"]


def examples(drivers):
    rows = {"Next lap": [], "Five-lap trend": [], "Pit next lap": []}
    for d in drivers:
        laps = d["laps"]
        for i,(a,b) in enumerate(zip(laps,laps[1:])):
            if a["reason"] or a["status"] != "1" or b["n"] != a["n"]+1:
                continue
            features = [a["time"],a["age"],a["n"],a["p"],
                        *[int(a["compound"]==c) for c in ("SOFT","MEDIUM","HARD")]]
            if None in features or not a["end"] or not b["end"]:
                continue
            base = [a["end"],b["end"],*features]
            rows["Pit next lap"].append([*base,int(bool(b["pit"]))])
            if not b["reason"] and b["status"]=="1" and b["stint"]==a["stint"]:
                rows["Next lap"].append([*base,b["time"]])
                future = laps[i+1:i+6]
                if len(future)!=5 or any(
                    l["reason"] or l["status"]!="1" or l["stint"]!=a["stint"]
                    or l["n"]!=a["n"]+j or not l["end"]
                    for j,l in enumerate(future,1)
                ):
                    continue
                trend = np.polyfit(range(5),[l["time"] for l in future],1)[0]
                rows["Five-lap trend"].append([a["end"],future[-1]["end"],*features,trend])
    return rows


def evaluate(drivers):
    report = []
    cutoff = np.percentile([l['end'] for d in drivers for l in d['laps'] if l['end']],70)
    for title, samples in examples(drivers).items():
        if len(samples)<100:
            continue
        a = np.array(samples)
        train, test = a[a[:,1]<cutoff], a[a[:,0]>=cutoff]
        if min(len(train),len(test))<20:
            continue
        x,y = train[:,2:-1],train[:,-1]
        xx,yy = test[:,2:-1],test[:,-1]
        pit = title.startswith("Pit")
        if pit and len(np.unique(y))<2:
            continue
        linear = make_pipeline(StandardScaler(), LogisticRegression() if pit else LinearRegression())
        forest = (RandomForestClassifier if pit else RandomForestRegressor)(
            n_estimators=100,min_samples_leaf=8,random_state=42)
        score = brier_score_loss if pit else mean_absolute_error
        base = np.full_like(yy,y.mean()) if pit else xx[:,0] if title=="Next lap" else np.zeros_like(yy)
        predictions = [base]
        for model in (linear,forest):
            model.fit(x,y)
            predictions.append(model.predict_proba(xx)[:,1] if pit else model.predict(xx))
        report.append(dict(title=title, train=len(y),test=len(yy),
                           scores=[round(score(yy,p),5) for p in predictions],
                           importance=dict(zip(FEATURES,forest.feature_importances_.round(4).tolist())),
                           events=int(yy.sum()) if pit else None,
                           p90=None if pit else round(np.percentile(abs(yy-predictions[-1]),90),3),
                           actual=yy.tolist(), predicted=predictions[-1].tolist()))
    return report


if __name__ == '__main__':
    with sqlite3.connect(DB) as db:
        sessions = db.execute("SELECT id,payload FROM snapshots WHERE id LIKE '%-R'").fetchall()
    save('models',{k:evaluate(json.loads(v)['drivers']) for k,v in sessions})
