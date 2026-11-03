# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project status

This repository is the start of an **AI CRM**. No application code, build tooling, or tests exist yet, so there are no build/lint/test commands to document. Update this file with real commands and architecture once the stack is scaffolded.

## About `Sample/`

`Sample/Project.md` is a **reference only**. It is a brief for a different product (a ride-hailing MVP), not a spec for this CRM. Use it as a template for *how* the user likes to structure work, not for *what* to build. Don't copy its domain (drivers, trips, dispatch) into the CRM.

Conventions from that brief that likely carry over (confirm with the user before relying on them):
- Work phase by phase: research and planning (competitive analysis, differentiation, MVP/V2/Future feature split, architecture and ERD, sprint roadmap) come **before** code, then build, then QA. Pause for the user's review after the planning phase.
- Use only free/open-source tools and free tiers. A previously preferred stack: Next.js (TypeScript, Tailwind), NestJS (REST + WebSockets), PostgreSQL, Redis, Docker containers per service orchestrated by `docker compose`, `.env.example`, migrations, seed data, one-command setup in the README.
- QA uses Playwright end-to-end tests and seeded demo accounts documented in the README.
- Packages, skills, and tools may be installed as needed, but **ask before installing system-level apps**.
- **Never delete** files, containers, volumes, or data.
