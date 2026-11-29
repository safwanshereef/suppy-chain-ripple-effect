# Week 3 Plan

Goal: use a Graph Neural Network (GNN) to predict the delay in days at every port, plant and customer when a disruption hits some ports.

## Steps

1. Install PyTorch and PyTorch Geometric.
2. Load the graph from Neo4j: 11 ports, 20 plants and 46 customers, with the HOSTED_AT, ROUTE and ORDERED_BY links.
3. Compute the real average delay of each plant and customer from the 9,215 orders.
4. Create simulated disruption scenarios on the real graph, since there is no real disruption data yet.
5. Train a three layer GraphSAGE model to predict the delay of every node.
6. Compare the model with a simple guess that only uses the old average delays.
7. Save the predictions in Neo4j and in predictions.json.
8. Add a prediction overlay to the dashboard: nodes turn yellow, orange or red by predicted extra delay.

## Status

- Plan and design: done
- Training and results: next
- Dashboard overlay: next

## Notes

- The ripple rule used to simulate training data is an assumption, and will be replaced when real disruption data is available.
- Database passwords are never stored in the code.
