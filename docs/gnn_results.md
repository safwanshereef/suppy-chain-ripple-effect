# GNN Results (Week 3)

## Setup

- Graph: 77 nodes (11 ports, 20 plants, 46 customers)
- Model: three GraphSAGE layers, 64 hidden units, trained for 60 epochs
- Training data: 2,000 simulated disruption scenarios (1,600 for training, 400 for testing). The disruption effect is an assumption: the extra delay halves with every hop from the disrupted port.

## Accuracy

- GNN average error on test scenarios: 0.219 days
- Simple guess that only uses the old average delays: 1.074 days

## Example prediction

A disruption with risk 0.9 at PORT01 (Rotterdam):

| Node | Predicted extra delay |
|---|---|
| PORT01 | +5.51 days |
| PLANT01 | +2.49 days |
| PLANT07 | +2.49 days |
| PLANT10 | +2.49 days |
| PORT02 | +1.24 days |

The delay is largest at the disrupted port and smaller further away, which is the ripple effect.

## Limits

- The training disruptions are simulated, so the accuracy shows that the model can learn how delay spreads, not that it is right for the real world.
- Real disruption data would replace the simulation later.
