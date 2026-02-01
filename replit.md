# Nexus-Lease

## Overview

Nexus-Lease is an AI-driven scheduling data bus for multi-family real estate. It acts as a "shadow system of record" that prevents double-bookings before the Property Management System (PMS) is even aware of leads. The system ingests scheduling data, maintains a local cache of active negotiations, and queues confirmed bookings for write-back to the PMS.

The application manages properties, units, agents, availability slots, and lead conversations through an AI coordinator that handles SMS-style interactions with prospects.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
- **Framework**: React 18 with TypeScript
- **Routing**: Wouter (lightweight router)
- **State Management**: TanStack React Query for server state
- **UI Components**: shadcn/ui component library built on Radix UI primitives
- **Styling**: Tailwind CSS with CSS variables for theming
- **Build Tool**: Vite

### Backend Architecture
- **Runtime**: Node.js with Express 5
- **Language**: TypeScript with ESM modules
- **API Style**: REST endpoints under `/api/*`
- **Development**: tsx for hot-reloading TypeScript

### Database Layer
- **ORM**: Drizzle ORM with PostgreSQL dialect
- **Schema Location**: `shared/schema.ts` (shared between client and server)
- **Migrations**: Drizzle Kit with `db:push` command
- **Connection**: node-postgres (pg) pool

### Core Data Models
- **Properties**: Multi-family buildings with timezone awareness
- **Units**: Individual rental units with vacancy status (Vacant/Occupied/Notice)
- **Agents**: Leasing agents linked to properties
- **Availability Cache**: Time slots with status (AVAILABLE, SOFT_LOCK, BOOKED, PMS_BLOCKED)
- **Active Negotiations**: Pending "soft locks" to prevent double-booking
- **Lead Conversations**: State machine tracking (INQUIRY → OFFERING → CONFIRMED)

### Key Design Patterns
- **Adapter Pattern**: PMS interactions go through `PMSAdapter` interface. Currently uses `MockPMSProvider`, designed for future integrations (e.g., Yardi)
- **Soft Lock System**: 10-minute TTL locks on time slots during active negotiations
- **Write-Back Queue**: Confirmed bookings queued for PMS synchronization
- **State Machine**: Strict conversation states prevent premature confirmations

### Project Structure
```
client/          # React frontend
  src/
    components/  # UI components (shadcn/ui)
    pages/       # Route components
    hooks/       # Custom React hooks
    lib/         # Utilities and query client
server/          # Express backend
  services/      # Business logic (availability, PMS adapter, mock data)
  routes.ts      # API endpoint definitions
  storage.ts     # Database operations
shared/          # Shared TypeScript types and schema
  schema.ts      # Drizzle schema definitions
```

## External Dependencies

### Database
- **PostgreSQL**: Primary database (connection via `DATABASE_URL` environment variable)
- **Drizzle ORM**: Type-safe database queries and schema management

### Third-Party Services (Planned)
- **LLM Integration**: GPT-4o for AI coordinator (handles SMS-style prospect interactions)
- **PMS Integrations**: Adapter pattern ready for Yardi and other property management systems

### Key NPM Packages
- `drizzle-orm` / `drizzle-zod`: Database ORM and Zod schema generation
- `@tanstack/react-query`: Server state management
- `express`: HTTP server framework
- `connect-pg-simple`: PostgreSQL session store
- `date-fns`: Timezone-aware date handling
- Radix UI primitives: Accessible component foundations