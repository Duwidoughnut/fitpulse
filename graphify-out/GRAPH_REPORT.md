# Graph Report - SEMPROJ-GROUP-9-TEAM  (2026-12-02)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1325 nodes · 3314 edges · 58 communities (50 shown, 8 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 96 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `fc4340ee`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Community 0
- Community 1
- Community 2
- Community 3
- Community 4
- Community 5
- Community 6
- Community 7
- Community 8
- Community 9
- Community 10
- Community 11
- Community 12
- Community 13
- Community 14
- Community 15
- Community 16
- Community 17
- Community 18
- Community 19
- Community 20
- Community 21
- Community 22
- Community 23
- Community 24
- Community 25
- Community 26
- Community 27
- Community 28
- Community 29
- Community 30
- Community 31
- Community 32
- Community 33
- Community 34
- Community 35
- Community 36
- Community 37
- Community 38
- Community 39
- Community 40
- Community 41
- Community 42
- Community 43
- Community 44
- Community 45
- Community 46
- Community 47
- Community 48
- Community 49
- Community 50
- Community 51
- Community 52
- Community 53
- Community 54
- Community 55
- Community 56

## God Nodes (most connected - your core abstractions)
1. `react` - 57 edges
2. `apiRequest()` - 54 edges
3. `useAuth()` - 38 edges
4. `UserPage()` - 29 edges
5. `registerApiRoutes()` - 29 edges
6. `createDependencies()` - 27 edges
7. `express` - 26 edges
8. `Icon()` - 25 edges
9. `AdminStaffPage()` - 25 edges
10. `createSupabaseAccountService()` - 24 edges

## Surprising Connections (you probably didn't know these)
- `markRead()` --indirect_call--> `key()`  [INFERRED]
  src/components/admin/dashboard/AdminDashboard.jsx → server/services/adminNotifications.js
- `fetchCard()` --indirect_call--> `token()`  [INFERRED]
  src/components/admin/dashboard/useDashboardData.js → scripts/test-supabase-accounts.mjs
- `createDependencies()` --indirect_call--> `passwordPolicy()`  [INFERRED]
  server/bootstrap/createDependencies.js → shared/passwordPolicy.js
- `loadCode()` --indirect_call--> `token()`  [INFERRED]
  src/components/MemberQr.jsx → scripts/test-supabase-accounts.mjs
- `captureCloseup()` --indirect_call--> `token()`  [INFERRED]
  src/components/mobile/CreateMemberSheet.jsx → scripts/test-supabase-accounts.mjs

## Import Cycles
- None detected.

## Communities (58 total, 8 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.06
Nodes (24): BiometricWorkerTests, best_face(), check_motion_evidence(), configure_tesseract(), cosine(), crop_philid_card(), descriptor(), document_guidance() (+16 more)

### Community 1 - "Community 1"
Cohesion: 0.08
Nodes (45): AdminAnalytics(), useAnalyticsResource(), validPayload, AttendanceChart(), ChartCard(), MembershipStatusChart(), PaymentMethodsChart(), RevenueChart() (+37 more)

### Community 2 - "Community 2"
Cohesion: 0.08
Nodes (34): supabase, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, passwordPolicy(), passwordPolicyMessage, AdminStaffPage, App(), ChangePasswordPage (+26 more)

### Community 3 - "Community 3"
Cohesion: 0.06
Nodes (16): PaymentRepository, PaymentRepositoryError, ReportRepository, ReportRepositoryError, registerActivityAndPaymentRoutes(), reportRoutes(), emitPayment(), PaymentService (+8 more)

### Community 4 - "Community 4"
Cohesion: 0.08
Nodes (33): baseTime, emptyCounts, fixture(), iso(), registerApiRoutes(), createSupabaseAuthClient(), pendingOperations, withMemberAccountLock() (+25 more)

### Community 5 - "Community 5"
Cohesion: 0.05
Nodes (41): dependencies, cors@^2.8.6, dotenv@^18.0.7, express@^5.2.1, nodemailer@^10.0.15, qrcode@^1.5.4, react@^18.3.1, react-dom@^18.3.1 (+33 more)

### Community 6 - "Community 6"
Cohesion: 0.08
Nodes (27): query(), ADMIN_NAVIGATION, bannerStyles, Brand(), DashboardShell(), MEMBER_NAVIGATION, PATHS, DashboardSheetContext (+19 more)

### Community 7 - "Community 7"
Cohesion: 0.10
Nodes (20): AnalyticsRepository, readPages(), addDays(), AnalyticsService, centavos(), dateFormat, manilaDateKey(), midnight() (+12 more)

### Community 8 - "Community 8"
Cohesion: 0.16
Nodes (33): existingAccount, mockProject(), project, createMemberCode(), ensureMemberCodes(), accountPatch(), createSupabaseAccountService(), checkCollision() (+25 more)

### Community 9 - "Community 9"
Cohesion: 0.14
Nodes (23): react, token(), AuthContext, AuthProvider(), readSession(), useAuth(), AdminSettingsSection(), endpoints (+15 more)

### Community 10 - "Community 10"
Cohesion: 0.09
Nodes (10): MemberUpdateRepository, MemberUpdateRepositoryError, registerMemberUpdateRoutes(), MemberUpdateError, MemberUpdateService, createService(), MemberUpdateWorkflow, MemberUpdateWorkflowError (+2 more)

### Community 11 - "Community 11"
Cohesion: 0.10
Nodes (26): nodemailer, testMessages(), settings, adminId, app, clearCalls, equipmentId, memberId (+18 more)

### Community 12 - "Community 12"
Cohesion: 0.16
Nodes (20): ActivityChart(), AdminDashboardSection(), AdminMembersSection(), Icon(), ActivityRow(), manilaDay, manilaTime, MemberRow() (+12 more)

### Community 13 - "Community 13"
Cohesion: 0.12
Nodes (9): fixture(), MemberDeactivationRepository, accountRoutes(), deleteMemberAccount(), MemberDeactivationService, MemberDeactivationWorkflow, deletionError(), MemberDeletionService (+1 more)

### Community 14 - "Community 14"
Cohesion: 0.11
Nodes (8): PasswordRecoveryRepository, registerPasswordRecoveryRoutes(), PasswordRecoveryService, PasswordRecoveryWorkflowError, PasswordRecoveryWorkflow, generic, resetArgs, setup()

### Community 15 - "Community 15"
Cohesion: 0.06
Nodes (30): concurrency, cancel-in-progress, group, environment, runs-on, steps, BASE_PATH, VITE_API_URL (+22 more)

### Community 16 - "Community 16"
Cohesion: 0.22
Nodes (22): identityVerificationRoutes(), readMemberFaceProof(), respondFailure(), TYPE_SET, memberRegistrationRoutes(), BiometricError, script, verifyBiometric() (+14 more)

### Community 17 - "Community 17"
Cohesion: 0.12
Nodes (8): Membership, NOW, membershipRenewalRoutes(), createTestApp(), makeService(), MembershipError, MembershipService, createService()

### Community 18 - "Community 18"
Cohesion: 0.12
Nodes (19): expressions, GorillaArt(), ALERT_SECTIONS, avoidMobileActions(), bubblePosition(), clamp(), constrain(), DESTINATIONS (+11 more)

### Community 19 - "Community 19"
Cohesion: 0.13
Nodes (6): EquipmentRepository, registerEquipmentRoutes(), EquipmentError, EquipmentService, EquipmentWorkflow, EQUIPMENT_CATEGORIES

### Community 20 - "Community 20"
Cohesion: 0.18
Nodes (18): AdminPaymentsSection(), AdminNotifications(), formatDate(), AdminReports(), localDateTime(), RecordForm(), RockyDeleteError(), CATEGORIES (+10 more)

### Community 21 - "Community 21"
Cohesion: 0.13
Nodes (13): databasePath, root, check(), dataFile, logLine(), results, resultsFile, tempDirectory (+5 more)

### Community 22 - "Community 22"
Cohesion: 0.11
Nodes (16): dotenv, attendance, data, equipment, idMap, linkedProfiles, maintenance, methodsByName (+8 more)

### Community 23 - "Community 23"
Cohesion: 0.20
Nodes (15): check(), accountFromRow(), byId(), fail(), latestSubscriptions(), loadAccount(), loadDatabase(), same() (+7 more)

### Community 24 - "Community 24"
Cohesion: 0.18
Nodes (6): AttendanceRepository, scannerRoutes(), AttendanceError, AttendanceService, membershipFailure(), AttendanceWorkflow

### Community 25 - "Community 25"
Cohesion: 0.18
Nodes (15): AdminAttendanceSection(), AdminEquipmentSection(), DashboardDataContext, DataTable(), sortContent(), textContent(), EquipmentCategorySelect(), isFitPulseToken() (+7 more)

### Community 26 - "Community 26"
Cohesion: 0.18
Nodes (7): registerProfileUpdateRoutes(), authenticatePassword(), PasswordAuthenticationError, passwordAuthenticationError(), ProfileUpdateError, ProfileUpdateService, ProfileUpdateWorkflow

### Community 27 - "Community 27"
Cohesion: 0.23
Nodes (15): FitnessSculpture(), RockyPreference(), useGorilla(), MemberQr(), loadCode(), activityRows(), useReminderActivity(), date() (+7 more)

### Community 28 - "Community 28"
Cohesion: 0.19
Nodes (14): from(), checkMembershipReminderSetup(), checkDue(), runDue(), sendReminder(), databaseCode(), eventHash(), manilaDay() (+6 more)

### Community 29 - "Community 29"
Cohesion: 0.27
Nodes (10): createDependencies(), addMembershipDays(), availablePlan(), membershipStatus(), paymentMethod(), publicAccount(), validAccountInput(), generateTemporaryPassword() (+2 more)

### Community 30 - "Community 30"
Cohesion: 0.15
Nodes (7): database, headers, supabase, accounts, databasePath, initial, root

### Community 31 - "Community 31"
Cohesion: 0.21
Nodes (14): baseTime, fixture(), addMember(), createService(), iso(), memberFixture(), notificationsFor(), response() (+6 more)

### Community 32 - "Community 32"
Cohesion: 0.23
Nodes (12): createFitPulseApp(), startReminders(), createRuntimeConfig(), directory, loadEnvironmentFile(), httpErrorHandler(), { app, port, accountSeedWorkflow, startReminders, startRockyAlerts }, serverReady (+4 more)

### Community 33 - "Community 33"
Cohesion: 0.18
Nodes (8): createTestApp(), FACE_TEMPLATE, postRegistration(), MemberRegistrationError, MemberRegistrationService, createService(), composeMemberName(), normalizeNamePart()

### Community 34 - "Community 34"
Cohesion: 0.23
Nodes (7): registerChangePasswordRoutes(), ChangePasswordError, ChangePasswordService, ChangePasswordWorkflow, expectRejection(), setup(), valid

### Community 35 - "Community 35"
Cohesion: 0.16
Nodes (6): cwd, ./server/bootstrap/createFitPulseApp.js, embedding, frames, motion, setup()

### Community 36 - "Community 36"
Cohesion: 0.24
Nodes (7): acceptMemberTermsHandler(), passwordLoginHandler(), fakeAccount, fakeSupabase(), login(), issueProof(), MEMBER_TERMS_VERSION

### Community 37 - "Community 37"
Cohesion: 0.25
Nodes (9): jsonwebtoken@^9.0.3, express, jsonwebtoken, allowed(), eventRoutes(), isEventStaff(), gorillaEvents, gorillaTitles (+1 more)

### Community 38 - "Community 38"
Cohesion: 0.14
Nodes (6): data, inspect(), data, edgePath, runtimePlaywright, server

### Community 39 - "Community 39"
Cohesion: 0.23
Nodes (9): cleanupRejectedAuthUser(), CONFIRMED_SQL_REJECTIONS, identityDiagnostic(), isConfirmedRollback(), logAuthCreationDiagnostic(), MemberRegistrationWorkflow, MemberRegistrationWorkflowError, makeWorkflow() (+1 more)

### Community 40 - "Community 40"
Cohesion: 0.22
Nodes (10): FacialLoginChallenge(), STAGES, changeFromPrevious(), IdentityCamera(), photograph(), signature(), EMPTY_DETAILS, ID_TYPES (+2 more)

### Community 41 - "Community 41"
Cohesion: 0.22
Nodes (10): CreateMemberSheet(), captureCloseup(), captureTurn(), goBack(), moveTo(), resetIdScan(), submitDetails(), uploadIdFile() (+2 more)

### Community 42 - "Community 42"
Cohesion: 0.21
Nodes (9): checkSessionDatabase(), sessionDatabaseDiagnostic(), createSessionAuth(), checkSession(), createSession(), validateEventSession(), verifySession(), middleware() (+1 more)

### Community 43 - "Community 43"
Cohesion: 0.42
Nodes (7): AccountDeleteDialog(), Modal(), AdminMemberDialogs(), AdminOperationsDialogs(), AdminStaffDialogs(), memberBadge(), Pill()

### Community 44 - "Community 44"
Cohesion: 0.24
Nodes (7): @supabase/supabase-js, dataPath, ensureAuthUser(), migrateDemoAccounts(), readHiddenPassword(), root, supabase

### Community 45 - "Community 45"
Cohesion: 0.31
Nodes (3): MemberRegistrationPersistenceError, MemberRegistrationRepository, request

### Community 47 - "Community 47"
Cohesion: 0.25
Nodes (3): MembershipRenewalWorkflow, paymentDetails, planRecord

### Community 53 - "Community 53"
Cohesion: 0.52
Nodes (7): createFitPulseEvents(), broadcast(), disconnect(), disconnectSession(), emitEvent(), subscribe(), validate()

### Community 54 - "Community 54"
Cohesion: 0.33
Nodes (5): printWidth, semi, singleQuote, tabWidth, trailingComma

### Community 55 - "Community 55"
Cohesion: 0.47
Nodes (4): DAY_MS, MEMBERSHIP_PLANS, MembershipPlanField(), price()

## Knowledge Gaps
- **1 isolated node(s):** `./server/bootstrap/createFitPulseApp.js`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 385 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **8 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `Community 9` to `Community 1`, `Community 2`, `Community 5`, `Community 6`, `Community 40`, `Community 43`, `Community 12`, `Community 18`, `Community 20`, `Community 25`, `Community 27`?**
  _High betweenness centrality (0.102) - this node is a cross-community bridge._
- **What connects `./server/bootstrap/createFitPulseApp.js` to the rest of the system?**
  _1 weakly-connected nodes found - possible missing edges._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.058823529411764705 - nodes in this community are weakly interconnected._
- **Why does `gorillaEvents` connect `Community 37` to `Community 2`, `Community 12`, `Community 16`, `Community 18`, `Community 19`, `Community 24`, `Community 28`?**
  _High betweenness centrality (0.084) - this node is a cross-community bridge._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.07773664727657324 - nodes in this community are weakly interconnected._
- **Why does `express` connect `Community 37` to `Community 32`, `Community 33`, `Community 35`, `Community 4`, `Community 5`, `Community 36`, `Community 7`, `Community 3`, `Community 11`, `Community 13`, `Community 16`, `Community 17`, `Community 21`, `Community 24`, `Community 31`?**
  _High betweenness centrality (0.067) - this node is a cross-community bridge._
- **Should `Community 2` be split into smaller, more focused modules?**
  _Cohesion score 0.08176100628930817 - nodes in this community are weakly interconnected._