import json
import numpy as np
import spacy
import torch
import torch.nn.functional as F
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from torch_geometric.nn import SAGEConv

# ---------- 1. Load the saved graph and the trained GNN ----------
with open("gnn_graph.json") as f:
    g = json.load(f)

node_ids = g["node_ids"]
idx = {n: i for i, n in enumerate(node_ids)}
N = len(node_ids)
baseline = np.array(g["baseline"])
type_onehot = np.array(g["type_onehot"])
deg_n = np.array(g["deg_n"])
base_n = np.array(g["base_n"])
edge_index = torch.tensor(g["edge_index"], dtype=torch.long)


class DelayGNN(torch.nn.Module):
    def __init__(self, in_dim=6, hidden=64):
        super().__init__()
        self.c1 = SAGEConv(in_dim, hidden)
        self.c2 = SAGEConv(hidden, hidden)
        self.c3 = SAGEConv(hidden, hidden)
        self.out = torch.nn.Linear(hidden, 1)

    def forward(self, x, edge_index):
        x = F.relu(self.c1(x, edge_index))
        x = F.relu(self.c2(x, edge_index))
        x = F.relu(self.c3(x, edge_index))
        return self.out(x).squeeze(-1)


model = DelayGNN()
model.load_state_dict(torch.load("delay_gnn.pt", map_location="cpu"))
model.eval()

# ---------- 2. The news reader (same rules as Week 2) ----------
with open("port_city_map.json") as f:
    port_city = json.load(f)
city_port = {city.lower(): code for code, city in port_city.items()}
nlp = spacy.load("en_core_web_sm")

LABELS = {"GPE", "LOC", "FAC", "ORG"}
HIGH = ["strike", "walkout", "shutdown", "closure", "suspend", "cyclone", "cyber attack", "flooding", "halted", "fire", "blockade"]
MEDIUM = ["congestion", "delay", "warning", "backlog", "breakdown", "shortage"]
RESOLVED = ["reopened", "called off", "no impact", "resumed"]


def score(text):
    t = text.lower()
    if not any(k in t for k in HIGH + MEDIUM):
        return 0.0
    if any(k in t for k in RESOLVED):
        return 0.1
    if any(k in t for k in HIGH):
        return 0.9
    return 0.6


# ---------- 3. Predictions for Now, 30, 60 and 90 days ----------
HORIZONS = [0, 30, 60, 90]
HALF_LIFE = 45.0   # assumption: a disruption fades by half every 45 days

current_risk = {}
events = []
clients = set()


def predict(risk_by_port, scale=1.0):
    risk = np.zeros(N)
    for code, r in risk_by_port.items():
        risk[idx[code]] = r * scale
    x = np.column_stack([type_onehot, deg_n, base_n, risk])
    with torch.no_grad():
        out = model(torch.tensor(x, dtype=torch.float), edge_index).numpy()
    return np.clip(out, 0, None)


def build_state():
    horizons = {}
    for d in HORIZONS:
        pred = predict(current_risk, 0.5 ** (d / HALF_LIFE))
        horizons[str(d)] = {
            nid: {
                "delay": round(float(pred[i]), 2),
                "extra": round(float(max(pred[i] - baseline[i], 0)), 2),
            }
            for i, nid in enumerate(node_ids)
        }
    return {"risk": current_risk, "events": events[-5:], "horizons": horizons}


async def broadcast():
    state = build_state()
    for ws in list(clients):
        try:
            await ws.send_json(state)
        except Exception:
            clients.discard(ws)


# ---------- 4. The server ----------
app = FastAPI(title="AtmoGraph API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


class News(BaseModel):
    text: str


@app.get("/")
def health():
    return {"status": "AtmoGraph API is running", "nodes": N}


@app.get("/state")
def state():
    return build_state()


@app.post("/news")
async def news(item: News):
    risk = score(item.text)
    matched = []
    if risk > 0:
        for ent in nlp(item.text).ents:
            if ent.label_ in LABELS:
                for city, code in city_port.items():
                    if city in ent.text.lower() and code not in matched:
                        matched.append(code)
    for code in matched:
        if risk <= 0.1:
            current_risk[code] = risk
        else:
            current_risk[code] = max(current_risk.get(code, 0), risk)
    if matched:
        events.append({"text": item.text, "ports": matched, "risk": risk})
        await broadcast()
    return {"risk": risk, "ports": matched}


@app.post("/reset")
async def reset():
    current_risk.clear()
    events.clear()
    await broadcast()
    return {"status": "reset"}


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket):
    await ws.accept()
    clients.add(ws)
    await ws.send_json(build_state())
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        clients.discard(ws)