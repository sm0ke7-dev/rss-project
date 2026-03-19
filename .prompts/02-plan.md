---
name: "RSS Aggregator — Plan"
description: "Stage 2: Design architecture, define phases, and produce implementation plan"
stage: 2
previous: "01-research.md"
next: "03-implement.md"
consumes: "research-output.md"
---

# Plan: RSS Aggregation System

You are a senior software architect designing the implementation plan for a unified RSS aggregation system. You have research findings available in `research-output.md` — read that first.

## Context

We are building an RSS aggregation tool that:
- Mashes multiple content sources into a single composite feed
- 3 source types: brand content (YouTube/SoundCloud), static authority assets (.edu/.gov PDFs), continuous freshness (non-competing RSS feeds)
- Dual output: XML feed + HTML embed page
- Phase 1 = fetch/render/composite view. Phase 2 = database layer.
- Must signal "living entity" to search engines through freshness and authority

## Planning Tasks

### 1. Architecture Design
- Define the overall system architecture (input → process → output pipeline)
- Design the unified data model for feed items across all source types
- Define the module/component breakdown
- Determine how sources are configured (config file? CLI? Both?)

### 2. Phase 1 Breakdown (Core MVP)
Break Phase 1 into implementable tasks with clear acceptance criteria:

- **Source Fetchers**: Individual modules for each source type
  - RSS/Atom feed fetcher
  - YouTube playlist fetcher (via RSS or API)
  - SoundCloud fetcher
  - Static PDF/document ingester
- **Feed Compositor**: Merges items, applies ordering/weighting, deduplication
- **XML Generator**: Produces valid RSS 2.0 XML output
- **HTML Generator**: Produces styled, embeddable HTML page
- **Configuration**: How sources and output settings are defined
- **CLI/Runner**: How the tool is invoked and scheduled

### 3. Phase 2 Outline (Database Layer)
- What does the database add? (History, dedup, analytics, caching?)
- Schema sketch
- Migration path from Phase 1's file-based approach

### 4. File Structure
Define the project directory layout:
```
src/
  fetchers/      — one per source type
  compositor/    — feed merging logic
  generators/    — xml and html output
  config/        — configuration handling
  types/         — shared type definitions
```

### 5. Implementation Order
- What to build first, second, third
- Dependencies between components
- Where to put integration test checkpoints

## Output Format

Produce a `PLAN.md` in the project root with:
1. **Architecture Overview** — diagram-in-text showing the data flow
2. **Data Model** — the unified feed item type definition
3. **Phase 1 Tasks** — ordered, checkable task list with acceptance criteria
4. **Phase 2 Outline** — high-level scope for the database phase
5. **File Structure** — the project layout
6. **Key Decisions** — resolved decisions from research + any new ones
7. **Risks** — what could go wrong and mitigations
