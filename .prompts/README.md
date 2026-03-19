---
name: "RSS Aggregator Pipeline"
description: "3-stage meta-prompt pipeline for building the RSS aggregation system"
---

# RSS Aggregator — Meta-Prompt Pipeline

A 3-stage Claude-to-Claude pipeline for building a unified RSS aggregation system.

## Stages

| Stage | File | Purpose | Produces |
|-------|------|---------|----------|
| 1 | `01-research.md` | Technical research — libraries, APIs, patterns | `research-output.md` |
| 2 | `02-plan.md` | Architecture & implementation plan | `PLAN.md` |
| 3 | `03-implement.md` | Code execution against the plan | Working codebase |

## How to Run

Execute sequentially — each stage consumes the output of the previous:

```
/run-prompt .prompts/01-research.md
# Review research-output.md, adjust if needed
/run-prompt .prompts/02-plan.md
# Review PLAN.md, adjust if needed
/run-prompt .prompts/03-implement.md
```

## Pipeline Flow

```
[01-research] → research-output.md → [02-plan] → PLAN.md → [03-implement] → working code
```
