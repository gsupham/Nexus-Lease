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

**Supply Side:**
- **Properties**: Multi-family buildings with timezone awareness
- **Units**: Individual rental units with vacancy status (Vacant/Occupied/Notice), profile details (bedrooms, bathrooms, sqft, amenities)
- **Agents**: Leasing agents linked to properties, can be assigned to units
- **Availability Cache**: Time slots with status (AVAILABLE, SOFT_LOCK, BOOKED, PMS_BLOCKED)
- **Active Negotiations**: Pending "soft locks" to prevent double-booking (10-min TTL)

**Demand Side:**
- **Lead Conversations**: State machine tracking (INQUIRY → OFFERING → SOFT_LOCKED → CONFIRMED_PENDING_PMS → CONFIRMED)
  - Sources: SMS, PHONE, APARTMENTS_COM, FACEBOOK, ZILLOW, WALK_IN, OTHER
  - Includes prospect contact info (name, phone, email)
  - Links to activeUnitId and assignedAgentId
  - **Disposition tracking**: Closure outcomes (NO_AVAILABILITY, DECLINED, NO_RESPONSE, BOOKED) - null means still open
- **Messages**: Full conversation history with direction (INBOUND/OUTBOUND) and sender type (PROSPECT/AI/AGENT)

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
    pages/       # Route components (dashboard, leads, calendar, properties, agents, unit-detail)
      public/    # Public-facing pages (property-list, property-page, unit-page with tour scheduling)
    hooks/       # Custom React hooks
    lib/         # Utilities and query client
server/          # Express backend (standard flat structure)
  jobs/          # Background processes (soft lock cleanup, future queue workers)
  services/      # Business logic (availabilityEngine, bookingService, pmsAdapter, aiCoordinator, etc.)
  middleware/    # Express middleware (permissionMiddleware)
  routes/        # Route handlers (smsRoutes)
  lib/           # API helpers (asyncHandler, sendSuccess, etc.)
  storage.ts     # IStorage interface & Drizzle implementation
  routes.ts      # Main API endpoint definitions
shared/          # Shared TypeScript types and schema
  schema.ts      # Drizzle schema definitions
```

### Navigation Structure
Dashboard → Leads → Calendar → Properties → Agents (collapsible sidebar)

### Calendar Architecture (Three Levels)
- **Tenant-level calendar** (Master Calendar): Composite view of ALL properties. Uses `GET /api/calendar/tenant` endpoint. Features property filter sidebar with color-coded checkboxes. Accessible from the "Calendar" menu item in the sidebar. Color codes by property.
- **Property-level calendar**: Composite view showing all unit calendars layered together. Uses `GET /api/calendar/property/:propertyId` endpoint. Features unit filter sidebar with color-coded checkboxes. Accessible from the property detail page's Calendar tab. Color codes by unit. Does NOT allow switching properties.
- **Unit-level calendar**: Single-unit view locked to the page's unit with no selector. Uses `GET /api/calendar/:unitId` endpoint. Accessible from the unit detail page's Calendar tab.
- All three share the same 14-day x 10-hour grid layout with slot click interactions for booking/appointment details.
- All three calendar endpoints return identical response structure: `{ availability, negotiations }` where negotiations include both `id` (soft lock ID) and `slotId` (availability cache ID).
- Route ordering: `/api/calendar/tenant` > `/api/calendar/property/:propertyId` > `/api/calendar/:unitId`

### Public Property Portal
- **Route prefix**: `/p` for public pages, `/api/public` for public API
- **Property List** (`/p`): Branded landing page with search bar, city filter buttons, property cards with vacancy counts
- **Property Detail** (`/p/:id`): Property info, photo gallery, available unit listings with rent/specs, contact info sidebar
- **Unit Detail** (`/p/:propertyId/units/:unitId`): Full unit details, amenities, floor plan, and "Schedule a Tour" dialog
- **Tour Scheduling Flow**: Prospect selects time slot → enters contact info → creates soft lock (10-min TTL) + lead conversation in SOFT_LOCKED state
- **Public API Endpoints**:
  - `GET /api/public/site-config` - Returns tenant template name and tenant name
  - `GET /api/public/properties` - Published properties with vacancy counts
  - `GET /api/public/properties/:id` - Property detail with published units
  - `GET /api/public/units/:id` - Unit detail with property info
  - `GET /api/public/units/:id/availability` - Available time slots (14-day window)
  - `POST /api/public/units/:id/book-tour` - Self-service tour booking (creates soft lock)
- **Publishing**: Properties and units have `isPublished` flag; toggled via admin PATCH endpoints

### Template System
- **Tenant-level templates**: `publicTemplate` column on tenants table (default: 'modern')
- **Available templates**: modern (default), classic (serif/elegant), minimal (clean/sparse)
- **Template Registry**: `client/src/pages/public/template-registry.ts` maps template names to lazy-loaded component sets
- **Wrapper Components**: `client/src/pages/public/public-wrapper.tsx` fetches site-config and renders the correct template
- **Template Files**:
  - Modern: `client/src/pages/public/property-list.tsx`, `property-page.tsx`, `unit-page.tsx`
  - Classic: `client/src/pages/public/templates/classic/`
  - Minimal: `client/src/pages/public/templates/minimal/`
- **Admin Template Picker**: Card on `/admin` page with 3-option selector and preview link
- **Admin API**: `GET /api/tenant/template`, `PATCH /api/tenant/template` (requires auth)
- **Adding new templates**: Create 3 components (PropertyList, PropertyPage, UnitPage), add to template-registry.ts, update PATCH endpoint enum

### AI Chat System (Agentic AI)
- **Design**: "AI-first" approach — AI chatbot is the primary prospect interaction method on public pages
- **Chat Widget**: `client/src/pages/public/chat-widget.tsx` — floating chat button on all public pages, rendered via `public-wrapper.tsx`
- **Chat Tools Service**: `server/services/chatToolsService.ts` — OpenAI function calling with 4 tools:
  - `searchProperties`: Search published units by city, bedrooms, max rent
  - `getUnitDetails`: Get full unit info (amenities, photos, pricing)
  - `checkAvailability`: Check available tour time slots (14-day window)
  - `bookTour`: Book a tour with soft lock (10-min TTL), creates lead with WEBSITE_CHAT source
- **Chat Sessions**: `chat_sessions` table tracks conversation history, links to lead conversations on booking
- **API Endpoints**:
  - `POST /api/public/chat/start` — Creates session, returns greeting
  - `POST /api/public/chat/message` — Sends message, returns AI reply with tool execution
- **AI Model**: GPT-4o via OpenAI function calling (tools + tool_choice: auto)
- **Lead Integration**: Bookings create leads with source `WEBSITE_CHAT`, state `SOFT_LOCKED`, flowing through same state machine

## External Dependencies

### Database
- **PostgreSQL**: Primary database (connection via `DATABASE_URL` environment variable)
- **Drizzle ORM**: Type-safe database queries and schema management

### Third-Party Services
- **Twilio**: SMS inbound/outbound via Replit connector (signature validation for webhook security)
- **OpenAI**: GPT-5.2 via Replit AI Integrations for AI coordinator (handles prospect conversations)
- **PMS Integrations**: Adapter pattern ready for Yardi and other property management systems

### SMS Integration Architecture
- **Webhook Endpoint**: `POST /api/sms/inbound` receives Twilio webhooks with signature validation
- **AI Coordinator**: `server/services/aiCoordinator.ts` generates contextual responses using OpenAI
- **Twilio Client**: `server/services/twilioClient.ts` handles outbound SMS using Replit connector credentials
- **MMS Support**: Messages table includes `mediaUrls` array and `twilioMessageSid` for media attachments
- **Security**: Webhook signature validation is mandatory in production; dev bypass requires explicit `TWILIO_BYPASS_VALIDATION=true`

### Permission Framework
- **Action Registry**: `server/services/actionRegistry.ts` defines all system actions with their permission rules
- **Permission Service**: `server/services/permissionService.ts` validates actions against state and role
- **Permission Middleware**: `server/middleware/permissionMiddleware.ts` protects API routes
- **Audit Logging**: All actions (permitted and denied) logged to `action_logs` table

**Role Hierarchy**:
- ADMIN: Full system access (manage agents, configure AI, view audit logs)
- MANAGER: Property and unit management, conversation handling
- AGENT: Conversation handling, lead management

**AI Permission Boundaries**:
- Actions validated against conversation state machine
- Rate limiting (e.g., 50 messages/hour, 20 soft locks/hour)
- Permitted actions list dynamically injected into AI prompt
- All AI actions logged for audit

**State-Based Permissions**:
- Actions only allowed from specific conversation states
- State transitions tracked in action_logs (previousState → newState)

### Key NPM Packages
- `drizzle-orm` / `drizzle-zod`: Database ORM and Zod schema generation
- `@tanstack/react-query`: Server state management
- `express`: HTTP server framework
- `connect-pg-simple`: PostgreSQL session store
- `date-fns`: Timezone-aware date handling
- Radix UI primitives: Accessible component foundations

## Development Patterns

### API Response Handling
- All JSON API routes use `asyncHandler` wrapper from `server/lib/apiHelpers.ts`
- Success responses use `sendSuccess(res, data, status?)`
- Error responses use `sendError(res, message, status?)` or `sendValidationError(res, errors)`
- Exception: Twilio webhooks return TwiML (XML) and use manual handling

### Request Validation
- All mutating endpoints use Zod schemas for validation
- Schemas with transforms (e.g., date parsing) use `safeParse` + `formatZodErrors`
- Simple schemas without transforms can use `validateBody` helper
- Validation errors return `{ error: "Validation failed", errors: [{field, message}] }`

### Storage Layer
- All database operations go through `IStorage` interface in `server/storage.ts`
- Business logic should NOT import `db` directly
- Use `storage.confirmBookingTransaction()` for atomic booking operations
- Transaction methods encapsulate multi-table operations

### Frontend Types
- Client-side interfaces differ from server types because:
  - JSON serialization converts Date objects to strings
  - API responses include computed fields (e.g., vacantCount, totalCount)
- Client interfaces are defined locally in page components

### Monitoring & Observability
- **Health Endpoint**: `GET /api/health` returns system health status (healthy/degraded/unhealthy), database latency, and PMS queue status
- **Metrics Endpoint**: `GET /api/metrics` returns soft lock metrics, booking funnel, action statistics, and slot availability counts
- **Action Logs**: `GET /api/admin/logs` returns filtered audit logs (supports `?actorId`, `?action`, `?since` query params)
- **Queue Status**: `GET /api/admin/queue` returns write-back queue details
- **Admin Dashboard**: `/admin` page displays real-time system health, metrics, booking funnel visualization, and action logs with filtering
- **Monitoring Services**: Located in `server/features/monitoring/` (healthService.ts, metricsService.ts)