# Nexus-Lease

## Overview
Nexus-Lease is an AI-driven scheduling data bus for multi-family real estate, designed to prevent double-bookings by acting as a "shadow system of record" ahead of Property Management Systems (PMS). It manages properties, units, agents, availability, and lead conversations through an AI coordinator. The system uses an "AI-first" approach where the chatbot is the PRIMARY booking interface — tours are scheduled with leasing agents at the property level (not tied to specific units).

## Recent Changes (Feb 2026)
- **Property-Centric Tour Model**: Tours now book agent time at the property level instead of unit-specific slots. Agents show prospects any units matching their preferences during the tour.
- **Availability Engine Rewrite**: `generateTourSlots()` now takes `propertyId`, finds available agents, generates slots from their work schedules, and falls back to tenant business hours (default 9-5 M-F, 10-2 Sat) if no agents are assigned.
- **Chatbot as Primary Booking Interface**: `checkAvailability` and `bookTour` AI tools now use `propertyId` instead of `unitId`. The chatbot collects intake preferences (bedrooms, budget) and books property tours.
- **Dual Notifications**: On booking, immediate email + SMS sent to prospect (confirmation) AND agent (prospect details + preferences). Uses Resend for email, Twilio for SMS. Notification errors now properly logged with `[NOTIFICATION ERROR]` prefix (previously silently swallowed). Notification results tracked and included in booking response.
- **Direct Booking on Property Page**: Public property pages now include a visual tour booking calendar (date picker → time slot grid → prospect info form). Uses `GET /api/public/properties/:id/availability` and `POST /api/public/properties/:id/book-tour`. Same availability engine and soft lock flow as chatbot.
- **Leasing Team on Property Page**: Public property API now returns assigned agents (name, role only — no private info). Displayed in a "Leasing Team" card at top of property detail sidebar.
- **Unit Pages Simplified**: Public unit pages no longer have booking forms. Instead, a "Schedule a Tour" button opens the AI chat widget. Tours can also be booked directly from the property page calendar.
- **Calendar Updated**: Admin calendar now uses property-level API (`/api/calendar/property/:propertyId`). Manual booking sends `propertyId` instead of `unitId`.
- **Schema Changes**: `availability_cache` has `propertyId` and `agentId` columns (unitId now nullable). `lead_conversations` has `activePropertyId`, `preferredBedrooms`, `preferredBudget`, `tourStartTime`, `tourEndTime`.
- **Landing Page**: Marketing page at `/landing` to promote the platform to landlords. Includes Contact Sales modal with form (saves to `contact_submissions` table). Login button links to `/login`. Unauthenticated users redirected to `/landing`.
- **Unified Conversation Handler**: `server/services/conversationHandler.ts` — single service that processes inbound messages from any channel (SMS, email, chat) through one AI brain with function calling. Old `aiCoordinator.ts` deleted (recoverable from git history). Includes escalation detection (keyword + AI response analysis) with `ESCALATED` disposition persistence.
- **Channel Adapter Pattern**: `ChannelAdapter` interface in conversationHandler.ts. SMS adapter implemented in `server/services/smsChannelAdapter.ts`. Adapters normalize inbound payloads → `InboundMessage`, send outbound via `OutboundMessage`. SMS inbound route refactored to use adapter + handler.
- **Schema**: Added `ESCALATED` to disposition enum for escalation tracking.
- **Agent Management System**: Full CRUD for agents — create, edit profile, delete with confirmation. Many-to-many agent↔property via `agent_property_assignments` junction table. Property assignment manager (add/remove). Work schedule editor with day toggles and time pickers.
- **Agent Name Split**: Single `name` field replaced with `firstName` + `lastName` columns across schema, storage, API, and all UI pages.
- **Phone Input**: Country code dropdown + phone number as separate UI inputs, combined to single E.164 string for storage.
- **Role Security**: Admin role removed from agent creation dialog (only Agent/Manager). Admin available in edit form for existing agents.
- **Schedule Fix**: workSchedule JSONB now typed as native object (not string). `parseSchedule()` helper handles both formats for backward compatibility.
- **Timezone-Aware Availability**: `generateTourSlots()` and `findAvailableAgent()` now interpret agent schedule hours in the property's timezone (e.g. America/Denver) and convert to UTC. Uses built-in `Intl.DateTimeFormat` — no external library needed. Helper functions: `localTimeToUtc()`, `getDayInTimezone()`.
- **Direct Booking (No Soft Locks)**: Booking endpoints (`book-tour` public page, chatbot `bookTour`, manual booking) now skip soft locks. They create `availability_cache` entries with status `BOOKED` directly via `createDirectBooking()`. Lead conversations created in `CONFIRMING` state. Soft lock enum values kept in schema for backward compatibility with existing records.
- **Codebase Cleanup (Feb 12)**: Removed dead soft lock code (endpoints, cleanup job, storage methods, frontend UI). Split `routes.ts` (723 → 67 lines) into 6 focused modules: `propertyRoutes`, `agentRoutes`, `calendarRoutes`, `availabilityRoutes`, `leadRoutes`, `adminRoutes`. Added inline documentation to key services. Fixed duplicate route handler and cancel tour source bug.
- **Timezone-Aware Frontend (Feb 12)**: Created `client/src/lib/timezone.ts` with `localTimeToUtc`, `getDayInTimezone`, `getHourInTimezone`, `formatInTimezone`, `formatTimeInTimezone`, `timezoneAbbreviation` helpers mirroring backend patterns. Admin calendar grids (calendar-view, property-detail, unit-detail) now compute slots via `localTimeToUtc()` instead of browser-local `addHours(startOfDay)`. All time displays on agent-detail and lead-detail use property timezone. Master calendar uses tenant timezone.
- **Agent-Aware Conflict Check (Feb 12)**: `checkPropertyAvailability()` in availabilityEngine.ts now checks per-agent conflicts — property only reports unavailable when ALL assigned agents are booked at a time. `PMS_BLOCKED` without agentId still blocks whole property. Enables concurrent multi-agent bookings at same timeslot.
- **Property Calendar: Agent-Based Grid (Feb 12)**: Property detail calendar tab refactored from unit-based lanes to agent-based lanes. `getSlotAgents()` matches availability entries by `agentId`. Sidebar shows assigned agents with color-coded toggles. Calendar cells display agent initials. Manual booking sends `propertyId` (not `unitId`). Appointment dialog links to agent profile instead of unit page.
- **Agent Appointment Details (Feb 12)**: Agent detail page "Upcoming Appointments" list now clickable. Opens appointment details dialog showing date/time, property, prospect contact info, conversation state, and links to View Conversation and View Property.

## User Preferences
Preferred communication style: Simple, everyday language.

## System Architecture

### Core Functionality
- **AI-Driven Scheduling**: Prevents double-bookings by maintaining a real-time availability cache and managing "soft locks" for active negotiations at the property level.
- **Lead Management**: Tracks lead conversations through a state machine (INQUIRY → OFFERING → SOFT_LOCKED → CONFIRMED_PENDING_PMS → CONFIRMED) from various sources (SMS, PHONE, APARTMENTS_COM, WEBSITE_CHAT, etc.).
- **Public Property Portal**: Provides branded landing pages, property and unit details, with AI chatbot as the tour scheduling interface.
- **AI Chat System**: An "AI-first" approach where the chatbot IS the booking interface. Uses OpenAI function calling for: searching properties, getting unit details, checking property-level availability, booking property tours, looking up/cancelling bookings, and portfolio summaries.
- **Calendar System**: Tenant-level and Property-level calendar views displaying agent bookings in a 14-day x 10-hour grid.
- **Template System**: Supports tenant-level customizable public portal templates (modern, classic, minimal) with an admin picker.
- **Permission Framework**: Role-based access control (ADMIN, MANAGER, AGENT) and state-based permissions, with all actions logged for audit.
- **Notification System**: Dual-channel (email + SMS) notifications to both prospects and agents on booking/cancellation.

### Tour Booking Flow
1. Prospect finds units via chatbot search or browsing public pages
2. Unit pages prompt opening the chatbot to schedule a tour
3. Chatbot checks property-level availability (agent schedules or business hours fallback)
4. Chatbot collects prospect info (name, phone, email) and preferences (bedrooms, budget)
5. Tour booked at property level with available agent
6. Immediate email + SMS sent to prospect (confirmation) and agent (prospect details)

### Technical Stack
- **Frontend**: React 18 with TypeScript, Wouter for routing, TanStack React Query for state, shadcn/ui (Radix UI) for components, Tailwind CSS for styling, and Vite for building.
- **Backend**: Node.js with Express 5, TypeScript (ESM), tsx for development. RESTful API.
- **Database**: PostgreSQL with Drizzle ORM for type-safe schema management and queries.
- **AI Model**: GPT-4o via OpenAI for AI coordinator and chatbot functionalities.

### Key Design Patterns
- **Property-Centric Availability**: Tours are property-level, not unit-level. Availability generated from agent work schedules with business hours fallback.
- **Adapter Pattern**: For PMS interactions, allowing flexible integration with various systems (e.g., Yardi).
- **Soft Lock System**: Configurable TTL locks (1-60 minutes, default 10) on time slots to prevent double-booking during negotiations. Now property+agent-scoped.
- **Write-Back Queue**: Queues confirmed bookings for asynchronous synchronization with the PMS.
- **State Machine**: Ensures strict progression of lead conversations and AI actions.
- **Modular Project Structure**: Separates client, server, and shared components, including dedicated services for business logic and middleware.
- **Extensible AI Tooling**: AI tasks are registered and permissioned, allowing for easy expansion of AI capabilities via configuration.

## External Dependencies

### Database
- **PostgreSQL**: Primary data store.

### Third-Party Services
- **Twilio**: For SMS inbound/outbound communication and booking notifications.
- **OpenAI**: Powers the AI coordinator and chatbot functionalities (GPT-4o).
- **Resend**: Sends transactional emails (booking confirmations, cancellation notices, agent notifications) via Replit connector integration.

### AI Tool Registry & Permissions
- **AI Task Registry**: `server/services/aiTaskRegistry.ts` — single source of truth for all 7 AI tasks (SEARCH_PROPERTIES, GET_UNIT_DETAILS, CHECK_AVAILABILITY, BOOK_TOUR, LOOKUP_BOOKING, CANCEL_TOUR, GET_PORTFOLIO_SUMMARY)
- **Per-Tenant Permissions**: `ai_tool_permissions` table with admin toggles on `/admin` page
- **Email Service**: `server/services/emailService.ts` — booking confirmation (prospect), agent tour notification, and cancellation emails via Resend
- **SMS Notifications**: `server/services/twilioClient.ts` — immediate SMS to both prospect and agent on booking
- **Extensibility**: Add new AI tool: (1) define in aiTaskRegistry, (2) add tool definition + execute case in chatToolsService, (3) update TOOL_TO_TASK_MAP → auto-appears in admin panel

### Tenant Settings System
- **Configuration**: `TenantSettings` interface in `shared/schema.ts` with `DEFAULT_TENANT_SETTINGS` for fallback values
- **Business Hours**: `DEFAULT_BUSINESS_HOURS` in schema — used as fallback when property has no assigned agents (default: M-F 9-5, Sat 10-2, Sun closed)
- **Storage**: Settings stored in `tenants.settings` JSONB column; `getTenantSettings()` merges defaults with stored values
- **Admin UI**: "General" tab on `/admin` page (first position) with grouped settings cards
- **Dynamic Behavior**: Soft lock duration, AI greeting, system prompt, business hours, and email from/reply-to/timezone all read from tenant settings at runtime
- **API**: `GET /api/admin/settings` returns merged defaults + tenant name; `PATCH /api/admin/settings` accepts tenantName + settings fields and updates both

### Key API Endpoints (Updated)
- `GET /api/calendar/property/:propertyId` — Property-level calendar data
- `POST /api/availability/check` — Check property availability (takes `propertyId`)
- `POST /api/availability/soft-lock` — Request soft lock (takes `propertyId`)
- `POST /api/availability/manual-book` — Manual booking (takes `propertyId`, optional `unitId`)
- `POST /api/admin/manual-block` — Block time (takes `propertyId`)
- `POST /api/availability/slots` — Create slot (takes `propertyId`, optional `agentId`)

### PMS Integrations
- Designed for integration with various Property Management Systems (e.g., Yardi) via an adapter pattern (currently using a MockPMSProvider).
