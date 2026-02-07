# Nexus-Lease

## Overview
Nexus-Lease is an AI-driven scheduling data bus for multi-family real estate, designed to prevent double-bookings by acting as a "shadow system of record" ahead of Property Management Systems (PMS). It manages properties, units, agents, availability, and lead conversations through an AI coordinator handling SMS interactions with prospects. The system ingests scheduling data, maintains a local cache of active negotiations, and queues confirmed bookings for write-back to the PMS.

## User Preferences
Preferred communication style: Simple, everyday language.

## System Architecture

### Core Functionality
- **AI-Driven Scheduling**: Prevents double-bookings by maintaining a real-time availability cache and managing "soft locks" for active negotiations.
- **Lead Management**: Tracks lead conversations through a state machine (INQUIRY → OFFERING → SOFT_LOCKED → CONFIRMED_PENDING_PMS → CONFIRMED) from various sources (SMS, PHONE, APARTMENTS_COM, etc.).
- **Public Property Portal**: Provides branded landing pages, property and unit details, and a self-service tour scheduling flow for prospects.
- **AI Chat System**: An "AI-first" approach for prospect interaction on public pages using a chat widget and OpenAI function calling for tasks like searching properties, getting unit details, checking availability, booking tours, looking up existing bookings, and cancelling tours.
- **Calendar System**: Three levels of calendar views (Tenant, Property, Unit) displaying availability and negotiations in a 14-day x 10-hour grid.
- **Template System**: Supports tenant-level customizable public portal templates (modern, classic, minimal) with an admin picker.
- **Permission Framework**: Role-based access control (ADMIN, MANAGER, AGENT) and state-based permissions, with all actions logged for audit.

### Technical Stack
- **Frontend**: React 18 with TypeScript, Wouter for routing, TanStack React Query for state, shadcn/ui (Radix UI) for components, Tailwind CSS for styling, and Vite for building.
- **Backend**: Node.js with Express 5, TypeScript (ESM), tsx for development. RESTful API.
- **Database**: PostgreSQL with Drizzle ORM for type-safe schema management and queries.
- **AI Model**: GPT-4o via OpenAI for AI coordinator and chatbot functionalities.

### Key Design Patterns
- **Adapter Pattern**: For PMS interactions, allowing flexible integration with various systems (e.g., Yardi).
- **Soft Lock System**: Configurable TTL locks (1-60 minutes, default 10) on time slots to prevent double-booking during negotiations.
- **Write-Back Queue**: Queues confirmed bookings for asynchronous synchronization with the PMS.
- **State Machine**: Ensures strict progression of lead conversations and AI actions.
- **Modular Project Structure**: Separates client, server, and shared components, including dedicated services for business logic and middleware.
- **Extensible AI Tooling**: AI tasks are registered and permissioned, allowing for easy expansion of AI capabilities via configuration.

## External Dependencies

### Database
- **PostgreSQL**: Primary data store.

### Third-Party Services
- **Twilio**: For SMS inbound and outbound communication, with webhook signature validation for security.
- **OpenAI**: Powers the AI coordinator and chatbot functionalities (GPT-4o).
- **Resend**: Sends transactional emails (booking confirmations, cancellation notices) via Replit connector integration.

### AI Tool Registry & Permissions
- **AI Task Registry**: `server/services/aiTaskRegistry.ts` — single source of truth for all 7 AI tasks (SEARCH_PROPERTIES, GET_UNIT_DETAILS, CHECK_AVAILABILITY, BOOK_TOUR, LOOKUP_BOOKING, CANCEL_TOUR, GET_PORTFOLIO_SUMMARY)
- **Per-Tenant Permissions**: `ai_tool_permissions` table with admin toggles on `/admin` page
- **Email Service**: `server/services/emailService.ts` — automatic booking confirmation and cancellation emails via Resend
- **Extensibility**: Add new AI tool: (1) define in aiTaskRegistry, (2) add tool definition + execute case in chatToolsService, (3) update TOOL_TO_TASK_MAP → auto-appears in admin panel

### Tenant Settings System
- **Configuration**: `TenantSettings` interface in `shared/schema.ts` with `DEFAULT_TENANT_SETTINGS` for fallback values
- **Storage**: Settings stored in `tenants.settings` JSONB column; `getTenantSettings()` merges defaults with stored values
- **Admin UI**: "General" tab on `/admin` page (first position) with grouped settings cards: Organization, Email Configuration, Scheduling & Tours, Leasing Office Contact, AI Chat Greeting
- **Dynamic Behavior**: Soft lock duration, AI greeting, system prompt, and email from/reply-to/timezone all read from tenant settings at runtime
- **API**: `GET /api/admin/settings` returns merged defaults + tenant name; `PATCH /api/admin/settings` accepts tenantName + settings fields and updates both

### PMS Integrations
- Designed for integration with various Property Management Systems (e.g., Yardi) via an adapter pattern (currently using a MockPMSProvider).