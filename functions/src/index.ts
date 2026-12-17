import './setup';
import { initializeApp } from 'firebase-admin/app';

initializeApp();

export { onUserCreate } from './authTrigger';
export { accountExists } from './accountExists';
export { beforeSignUp, beforeSignIn } from './signInGate';
export { setUserAccess } from './users';
export { handOverTimesheets } from './approverHandoff';
export { acceptRules } from './acceptRules';
export { reportProblem } from './reportProblem';
export { exportCsv, reportWeeks } from './reporting';
export { approveReviewedTimesheet, submitReviewedTimesheet } from './timesheetActions';
export { copyPreviousTimesheetWeek } from './timesheetCopy';
export { autoCloseStaleSessions } from './sessions';
export { healthCheck } from './health';
export { notifyNewUser, notifyTimesheet, weeklyReminder } from './notify';
export { onPushTokenWritten } from './pushTokens';
export { onTimesheetWritten } from './timesheetAudit';
// Post-deploy index/query verification (token-guarded; see probe.ts).
export { probeQueries } from './probe';
