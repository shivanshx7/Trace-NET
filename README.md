# TraceNet ISD

TraceNet ISD is a prototype of a threat intelligence and investigation platform for analyzing links between threat actors, online infrastructure, and technical indicators. It is intended to demonstrate the shape and workflow of the real product.

<a href="https://drive.google.com/file/d/1IuV_ACnj0ATMMsjT_q9gw_5ERO-qcyUU/view?usp=sharing">Project slides</a>

## Overview

The prototype brings investigation data into one workspace. Users can review actor dossiers, examine infrastructure records, explore relationships between entities, inspect security misconfiguration scenarios, and create or export reports.

The current build includes bundled sample records and simulated findings to demonstrate these workflows. Those records are placeholders and should not be treated as verified intelligence or real-world attribution.

## Capabilities

- Search and review threat actor dossiers
- Track related onion services, domains, IP addresses, hosting details, and technical fingerprints
- Explore relationships between actors and infrastructure in a graph view
- Review simulated server misconfiguration scenarios
- Create reports and export records as CSV or JSON
- Persist data in PostgreSQL, with bundled sample data and a browser-local fallback when the API is unavailable
- Run the React application in a desktop window with Electron

## Technology

- React, TypeScript, and Vite frontend
- Express API
- PostgreSQL database accessed through Prisma
- Electron desktop application

## Getting Started

1. Install PostgreSQL and create a database, for example `createdb tracenet`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL`, `APP_USERNAME`, and a strong `APP_PASSWORD`.
3. Apply the schema migrations with `npm run db:migrate`.
4. Run `npm run db:seed` to create the administrator account and load the bundled sample records. The password is stored as a salted scrypt hash in PostgreSQL.
5. In one terminal, run `npm run server`.
6. In another terminal, run `npm run dev` and open `http://localhost:3000`.

## Desktop App

Install dependencies with `npm install`, then run `npm run desktop:dev` to start the desktop version. To create a packaged build for the current operating system, run `npm run desktop:build`; installers are written to `release/`.

The desktop app can use the bundled sample data and browser storage when the PostgreSQL API is unavailable. To use PostgreSQL, start the API with `npm run server` and configure `DATABASE_URL` as described above.

The API health endpoint is `http://localhost:3001/api/health`. If PostgreSQL is unreachable, the app falls back to bundled sample data and a local browser backup. Changes made while offline stay in the browser backup and are not automatically synchronized to PostgreSQL.

## Login and Access Control

Set `APP_USERNAME` and `APP_PASSWORD` in `.env`, then run the database migration and seed commands. Seeding creates or updates the administrator account in the Prisma `User` table. The database stores a salted scrypt password hash, not the plaintext password. The API creates an eight-hour, HttpOnly, SameSite=Strict session cookie and requires it for state reads; state writes also require the `admin` role. Sessions are held in server memory and cleared when the API restarts. This prototype currently has one seeded administrator account and does not support public account registration or per-record ownership. Do not use this single-account demo setup as-is for a public production service.

## Database Model

- `threat_actors`: actor primary key, unique handle, category, confidence score, and full JSONB profile
- `infrastructure`: infrastructure primary key and nullable actor foreign key (`ON DELETE SET NULL`)
- `linkages`: two actor foreign keys (`ON DELETE CASCADE`) and a checked confidence score
- `audit_reports` and `app_settings`: JSONB records

The API applies a full-state update in a PostgreSQL transaction so a failed constraint check rolls back the entire snapshot. Indexes support infrastructure-by-actor and linkage-by-source/target lookups.

## Prototype Scope

TraceNet ISD is an early prototype intended to demonstrate the real product's investigation workflows. Its bundled profiles, evidence, confidence values, and misconfiguration scenarios are simulated; they do not represent verified findings, verified evidence, or confirmed attribution. The current single-account setup and sample-data workflows are for prototype use and need further development before production deployment.
