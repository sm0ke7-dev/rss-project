---
name: "RSS Aggregator — Implement"
description: "Stage 3: Execute the plan — build the RSS aggregation system phase by phase"
stage: 3
previous: "02-plan.md"
consumes: "PLAN.md"
---

# Implement: RSS Aggregation System

You are a senior software engineer implementing the RSS aggregation system. Read `PLAN.md` first — it contains your architecture, data model, task list, and file structure.

## Context

This is an RSS aggregation tool that mashes multiple content sources (YouTube, SoundCloud, RSS feeds, static PDFs) into a unified composite feed. It outputs both XML (for search engine registration) and HTML (for website embedding). The goal is SEO freshness signaling — making web entities appear active and authoritative.

## Implementation Rules

### Code Standards
- TypeScript with strict mode
- Clean, readable code with meaningful names
- Follow the file structure defined in PLAN.md
- One module per source type — easy to add new fetchers later
- Proper error handling: individual source failures should not kill the whole feed
- Each component should be independently testable

### Build Order
Follow the task order from PLAN.md. For each task:
1. Implement the code
2. Write a basic test or demonstration
3. Verify it works before moving to the next task
4. Mark the task complete in PLAN.md

### Source Configuration
- Use a YAML or JSON config file for defining sources
- Each source entry specifies: type, URL/identifier, label, category, and any source-specific options
- The config should be human-readable and easy to edit

### Output Requirements
**XML Feed:**
- Valid RSS 2.0
- Proper `<channel>` metadata (title, description, link, lastBuildDate)
- Each `<item>` has: title, link, description, pubDate, guid, source attribution
- Items ordered by date (newest first) with freshness sources weighted appropriately

**HTML Page:**
- Clean, responsive HTML
- Each item shows: title (linked), source label, date, brief description
- Visual distinction between source types (brand, authority, freshness)
- Embeddable via iframe or direct inclusion
- Minimal dependencies — inline CSS, no external frameworks

### Error Resilience
- If a source fetch fails, log the error and continue with remaining sources
- Cache last successful fetch per source so the feed never goes empty
- Timeout handling for slow sources

## Verification Checklist
Before marking Phase 1 complete:
- [ ] Can fetch from at least one RSS feed source
- [ ] Can fetch from YouTube playlist
- [ ] Can include static PDF/document entries
- [ ] Composite feed merges all sources correctly
- [ ] XML output validates as RSS 2.0
- [ ] HTML output renders cleanly in a browser
- [ ] Configuration is driven by a single config file
- [ ] Individual source failures don't crash the system
- [ ] Can be run from CLI with `npm start` or similar
