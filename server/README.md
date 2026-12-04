# Campus Tracer - Backend API

Backend service for **Campus Tracer**, a platform enabling university computer science departments to track, analyze, and visualize student GitHub activity with role-based access for students, faculty, coordinators, and administrators.

---

## Tech Stack

- **Runtime & Framework:** Node.js (ES Modules `"type": "module"`) with Express 5
- **Database:** MongoDB Atlas with Mongoose
- **Queues & Background Workers:** Redis + BullMQ (`ioredis`) for asynchronous sync jobs
- **GitHub Integration:** GitHub App & OAuth via `@octokit/rest` with automatic rate-limit backoff and retries
- **Webhooks:** HMAC SHA-256 signature verification and idempotent delivery tracking (`WebhookDelivery`)
- **Analytics & Heatmaps:** Daily contribution aggregation, streak tracking, department leaderboards, and language statistics
- **Project Tracking:** Academic project registration, milestone deliverables, deadline tracking, and faculty reviews
- **Admin, Reports & Notifications:** Faculty dashboard, weekly/monthly PDF-ready reports, inactivity scanning, and immutable `AuditLog` records
- **Technology Detection & AI Insights:** Automated language and framework detection, skill proficiency matrix, and AI-driven career/placement recommendations
- **Security & Cryptography:** 
  - Token Encryption: AES-256-GCM authenticated cipher (`TOKEN_ENCRYPTION_KEY`)
  - Authentication: JWT + Bcryptjs
  - Network Security: Helmet, CORS, Express Rate Limit
- **Configuration:** Fail-fast environment variable validation via `src/config/env.js`
- **Error Handling & Architecture:** Centralized `ApiError`, `ApiResponse`, `asyncHandler`, and structured `logger`

---

## Setup & Running

### 1. Configure Environment Variables
Copy `.env.example` to `.env` and populate your secrets:
```bash
cp .env.example .env
```
Ensure all variables defined in `.env.example` are present. `src/config/env.js` validates them at startup and fails fast if any are missing.

### 2. Install Dependencies
```bash
cd server
npm install
```

### 3. Run the Server
```bash
# Development mode with nodemon
npm run dev

# Production mode
npm start
```

### 4. Run Automated Tests
```bash
# Execute integration test suites (auth, student isolation, token encryption)
npm test
```

---

## Endpoints Implemented

### System Endpoints
| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `GET` | `/` | API status check | No |
| `GET` | `/api/health` | Live MongoDB Atlas connection & uptime | No |

### Authentication Endpoints (Step 2)
| Method | Endpoint | Description | Auth Required | Rate Limited |
|---|---|---|---|---|
| `POST` | `/api/auth/register` | Register new user (student / faculty) | No | Yes (30 req / 15 min) |
| `POST` | `/api/auth/login` | Login with email and password | No | Yes (30 req / 15 min) |
| `GET` | `/api/auth/me` | Fetch authenticated user profile | Bearer JWT | No |

### Students Directory & Profiles Endpoints
| Method | Endpoint | Description | Auth Required | Roles Permitted |
|---|---|---|---|---|
| `GET` | `/api/students` | Search & list student directory with pagination & department filters | Bearer JWT | All |
| `GET` | `/api/students/:id` | Fetch student campus profile & linked GitHub info | Bearer JWT | All |
| `PATCH` | `/api/students/:id` | Update profile fields (name, department, batch, roll number) | Bearer JWT | Student (self), Faculty, Admin |
| `GET` | `/api/students/:id/activity` | Student developer metrics, language breakdown & activity summary | Bearer JWT | Student (self), Faculty, Admin |
| `DELETE` | `/api/students/:id` | Deactivate student account | Bearer JWT | Faculty, Admin |

### GitHub Account Linking Endpoints (Step 3)
| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `GET` | `/api/github/connect` | Generate GitHub OAuth authorization URL | Bearer JWT |
| `POST` | `/api/github/callback` | Exchange OAuth code and link account | Bearer JWT |
| `POST` | `/api/github/link` | Direct / manual GitHub link with verified token | Bearer JWT |
| `GET` | `/api/github/account` | Fetch linked GitHub account details & sync state | Bearer JWT |
| `DELETE` | `/api/github/disconnect` | Unlink GitHub account from student profile | Bearer JWT |

### Repositories Endpoints (Step 4)
| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `GET` | `/api/repositories` | List repositories with filters & pagination | Bearer JWT |
| `POST` | `/api/repositories/sync` | Fetch & synchronize repositories from GitHub | Bearer JWT |
| `GET` | `/api/repositories/:id` | Get repository details by ID | Bearer JWT |
| `PATCH` | `/api/repositories/:id/tracking` | Toggle activity tracking (`isTracking`) | Bearer JWT |

### Commits Endpoints (Step 5)
| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `GET` | `/api/commits` | List commits with date range, search, filters & pagination | Bearer JWT |
| `GET` | `/api/commits/:id` | Get single commit details by ID | Bearer JWT |
| `POST` | `/api/commits/sync/:repositoryId` | Sync commit history for a repository from GitHub | Bearer JWT |

### Webhooks & Background Queues (Step 6)
| Method | Endpoint | Description | Auth Required | Rate Limited |
|---|---|---|---|---|
| `POST` | `/api/webhooks/github` | Ingest GitHub webhook events (`push`, `ping`, `star`, etc.) | HMAC SHA-256 Header | Yes (120 req / min) |

### Analytics Endpoints (Step 7)
| Method | Endpoint | Description | Auth Required | Roles Permitted |
|---|---|---|---|---|
| `GET` | `/api/analytics/contributions` | Daily and weekly contribution heatmap data | Bearer JWT | All |
| `GET` | `/api/analytics/streaks` | Current streak, longest streak, and active days | Bearer JWT | All |
| `GET` | `/api/analytics/leaderboard` | Top student contributors by timeframe & department | Bearer JWT | All |
| `GET` | `/api/analytics/department` | Department-wide activity, participation, and top languages | Bearer JWT | Faculty, Coordinator, Admin |

### Academic Projects Endpoints (Step 8)
| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `GET` | `/api/projects` | List projects with filters (department, batch, status) & pagination | Bearer JWT |
| `POST` | `/api/projects` | Register a new academic student project | Bearer JWT |
| `GET` | `/api/projects/:id` | Get project details and all associated milestones | Bearer JWT |
| `PATCH` | `/api/projects/:id` | Update project metadata, repo link, deadlines, or status | Bearer JWT |
| `DELETE` | `/api/projects/:id` | Delete project and associated milestones | Bearer JWT |

### Milestones Endpoints (Step 8)
| Method | Endpoint | Description | Auth Required | Roles Permitted |
|---|---|---|---|---|
| `GET` | `/api/milestones/project/:projectId` | List all milestones in order for a project | Bearer JWT | All |
| `POST` | `/api/milestones` | Add milestone with deadline & deliverables | Bearer JWT | Project Members / Faculty |
| `PATCH` | `/api/milestones/:id` | Update milestone status (auto-recalculates project progress %) | Bearer JWT | Project Members / Faculty |
| `POST` | `/api/milestones/:id/review` | Faculty mentor review with qualitative feedback and rating (1-5) | Bearer JWT | Faculty, Coordinator, Admin |
| `DELETE` | `/api/milestones/:id` | Delete milestone (recalculates project progress %) | Bearer JWT | Project Lead / Admin |

### Notifications Endpoints (Step 9)
| Method | Endpoint | Description | Auth Required | Roles Permitted |
|---|---|---|---|---|
| `GET` | `/api/notifications` | List user's notifications & unread counter | Bearer JWT | All |
| `PATCH` | `/api/notifications/:id/read` | Mark single notification as read | Bearer JWT | All |
| `POST` | `/api/notifications/mark-all-read` | Mark all unread notifications as read | Bearer JWT | All |
| `POST` | `/api/notifications/inactivity-alerts` | Scan department and trigger inactivity warnings | Bearer JWT | Faculty, Coordinator, Admin |

### Admin & Faculty Dashboard Endpoints (Step 9)
| Method | Endpoint | Description | Auth Required | Roles Permitted |
|---|---|---|---|---|
| `GET` | `/api/admin/dashboard` | Faculty overview dashboard: activity metrics & milestone health | Bearer JWT | Faculty, Coordinator, Admin |
| `GET` | `/api/admin/students` | Search and manage department students | Bearer JWT | Faculty, Coordinator, Admin |
| `PATCH` | `/api/admin/students/:id/role` | Update student role (creates immutable `AuditLog` entry) | Bearer JWT | Admin only |
| `PATCH` | `/api/admin/students/:id/status` | Activate/Deactivate student (creates `AuditLog` entry) | Bearer JWT | Admin only |
| `GET` | `/api/admin/audit-logs` | Retrieve system audit logs with actor and target filters | Bearer JWT | Admin only |

### Reports Endpoints (Step 9)
| Method | Endpoint | Description | Auth Required | Roles Permitted |
|---|---|---|---|---|
| `GET` | `/api/reports/weekly` | Weekly department activity and milestone compliance report | Bearer JWT | Faculty, Coordinator, Admin |
| `GET` | `/api/reports/monthly` | Monthly department performance, contributions and project throughput | Bearer JWT | Faculty, Coordinator, Admin |
| `GET` | `/api/reports/student/:studentId` | Comprehensive student performance dossier | Bearer JWT | Student (self), Faculty, Admin |

### Technologies & AI Insights Endpoints (Step 10)
| Method | Endpoint | Description | Auth Required | Roles Permitted |
|---|---|---|---|---|
| `GET` | `/api/technologies` | Catalog of detected technologies (languages, frameworks, DBs) | Bearer JWT | All |
| `GET` | `/api/technologies/student/:studentId` | Student's detected skills matrix categorized by tier | Bearer JWT | Student (self), Faculty, Admin |
| `POST` | `/api/technologies/detect/:studentId` | Trigger automated technology scan across student repositories | Bearer JWT | Student (self), Faculty, Admin |
| `GET` | `/api/technologies/insights/:studentId` | AI-generated developer profile insights and skill recommendations | Bearer JWT | Student (self), Faculty, Admin |
