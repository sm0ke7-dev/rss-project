---
name: "RSS Aggregator — Research"
description: "Stage 1: Research RSS parsing, feed formats, platform APIs, and SEO feed best practices"
stage: 1
next: "02-plan.md"
---

# Research: RSS Aggregation System

You are a senior software engineer researching the technical landscape for building a unified RSS aggregation system. Your goal is to produce a comprehensive technical research document that the planning stage will consume.

## Context

We are building an RSS Masher-style tool — an automated content aggregation system that:
- Aggregates multiple RSS/content feeds into a single composite "Super Feed"
- Draws from 3 source types: brand content (YouTube, SoundCloud), static authority assets (.edu/.gov PDFs), and continuous freshness sources (non-profit/non-competing RSS feeds)
- Outputs both XML feed (for search engine registration) and HTML page (for website embedding)
- Signals to search engines that the entity is a "living," active, authoritative source

## Research Tasks

### 1. RSS/Feed Parsing
- What are the best Node.js libraries for parsing RSS 2.0 and Atom feeds?
- How do you handle malformed or non-standard feeds gracefully?
- What are common feed formats and edge cases to handle?

### 2. Platform-Specific Content Ingestion
- **YouTube**: How to fetch playlist items via RSS or API? What's the YouTube RSS feed URL format? Rate limits?
- **SoundCloud**: How to fetch tracks/playlists? Is there an RSS endpoint or do we need the API?
- **PDF/.edu/.gov assets**: How to represent static documents as feed items? What metadata do we need?

### 3. Feed Generation & Output
- How to generate valid RSS 2.0 XML output in Node.js?
- What are the required and recommended RSS 2.0 elements for SEO?
- How to generate a styled HTML page from the same feed data?

### 4. SEO Considerations
- What signals in an RSS feed matter for search engine crawlers?
- How should items be ordered for maximum freshness signaling?
- Best practices for feed registration with Google, Bing, etc.

### 5. Architecture Patterns
- How do similar tools (RSS Masher, Zapier RSS, Feedly) structure their aggregation pipeline?
- What's the right data model for a composite feed item that can represent video, audio, PDF, and article content?
- Caching and update frequency strategies

### 6. Tech Stack Evaluation
- Compare: Node.js vs Python for this use case
- Database options for phase 2 (SQLite vs PostgreSQL vs MongoDB)
- Hosting/deployment considerations for scheduled feed updates

## Output Format

Produce a structured markdown document with:
1. **Findings** for each research area above
2. **Recommendations** — your top picks for libraries, patterns, and architecture
3. **Risks & Unknowns** — things that need prototyping or could block progress
4. **Key Decisions Needed** — choices the planning stage must resolve

Save your research output to `research-output.md` in the project root.
