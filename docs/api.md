# AtmoGraph API

A FastAPI server that holds the trained GNN and the spaCy news reader, and pushes live predictions to the dashboard.

## Run

    pip install fastapi uvicorn websockets
    python -m uvicorn main:app --port 8000

Files needed next to main.py: delay_gnn.pt, gnn_graph.json and port_city_map.json.

## Endpoints

- GET / : health check
- GET /state : current risk and predictions for Now, 30, 60 and 90 days
- POST /news : send a headline, the server finds the port, scores the risk and updates every client
- POST /reset : clear all risk
- WebSocket /ws : pushes the new state to the dashboard after every news item

## How the time steps work

The GNN predicts the delay for the current risk. For 30, 60 and 90 days the risk is multiplied by 0.5 to the power of days divided by 45 (an assumed half life of 45 days). This is an assumption, not learned from data.

## Notes

- Headlines are sent by hand or from the dashboard. Reading live news feeds is a possible extension.
- No database passwords are stored in the code.
