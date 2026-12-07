export type CanonicalRole = 'aslab' | 'asprak' | 'praktikan';
export type UserRole =
  | CanonicalRole
  | 'asisten'
  | 'Aslab'
  | 'Asprak'
  | 'Asisten'
  | 'Praktikan'
  | null;

export function normalizeRole(raw?: string | null): CanonicalRole {
  const lower = String(raw || '').trim().toLowerCase();
  if (lower === 'aslab') return 'aslab';
  if (lower === 'asprak' || lower === 'asisten') return 'asprak';
  return 'praktikan';
}

export function getRoleDisplayLabel(role?: UserRole): string {
  const norm = normalizeRole(role);
  if (norm === 'aslab') return 'Aslab (Asisten Lab)';
  if (norm === 'asprak') return 'Asprak (Asisten Praktikum)';
  return 'Praktikan';
}

export type UserProfile = {
  uid: string;
  name: string;
  email: string;
  role: CanonicalRole;
  nim?: string;
  createdAt: string;
  updatedAt: string;
};

export type Course = {
  id: string;
  code: string;
  name: string;
  semester?: string;
  aslabUid: string;
  aslabName?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CourseAssignment = {
  id: string;
  courseId: string;
  aslabUid: string;
  assignedAt: string;
};

export type Laboratory = {
  id: string;
  labCode: string;
  courseId: string;
  courseName?: string;
  name: string;
  locationName: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  maxAccuracyMeters: number;
  gracePeriodMinutes: number;
  lateFineAmount: number; // Integer Rupiah (IDR)
  isActive: boolean;
  labType?: 'regular' | 'demo';
  isDemo?: boolean;
  aslabUid: string;
  createdAt: string;
  updatedAt: string;
};

export type LabMembershipRole = 'praktikan' | 'asprak';
export type LabMembershipStatus = 'active' | 'transferred' | 'removed';

export type LabMembership = {
  id: string;
  labId: string;
  labName?: string;
  courseId: string;
  courseName?: string;
  userUid: string;
  userName: string;
  userEmail: string;
  nim?: string;
  role: LabMembershipRole;
  status: LabMembershipStatus;
  assignedBy?: string;
  assignedAt: string;
  updatedAt: string;
};

export type UserInvitation = {
  id: string;
  email: string;
  nim: string;
  name: string;
  role: LabMembershipRole;
  labId: string;
  labName?: string;
  courseId: string;
  status: 'pending' | 'claimed';
  invitedBy: string;
  createdAt: string;
  claimedAt?: string;
  claimedByUid?: string;
};

export type PracticumClass = {
  id: string;
  name: string;
  practicumName: string;
  courseId?: string;
  labId?: string;
  assistantUid: string;
  assistantName?: string;
  createdAt: string;
  updatedAt: string;
};

export type ClassEnrollment = {
  id: string;
  classId: string;
  studentUid: string;
  studentName: string;
  studentEmail: string;
  enrolledAt: string;
};

export type SessionStatus =
  | 'scheduled'
  | 'open'
  | 'closed'
  | 'Belum Dibuka'
  | 'Berlangsung'
  | 'Selesai';

export function getSessionStatusLabel(
  status: SessionStatus | string
): 'Belum Dibuka' | 'Berlangsung' | 'Selesai' {
  if (status === 'open' || status === 'Berlangsung') return 'Berlangsung';
  if (status === 'closed' || status === 'Selesai') return 'Selesai';
  return 'Belum Dibuka';
}

export type SessionPolicySnapshot = {
  labId?: string;
  labName: string;
  locationName?: string;
  labLatitude: number;
  labLongitude: number;
  radiusMeters: number;
  maxAccuracyMeters: number;
  gracePeriodMinutes: number;
  lateFineAmount: number; // Integer Rupiah
  isDemo?: boolean;
  labType?: 'regular' | 'demo';
  capturedAt: string;
};

export type PracticumSession = {
  id: string;
  classId: string;
  className: string;
  practicumName: string;
  courseId?: string;
  labId?: string;
  assistantUid: string;
  assistantName?: string;
  date: string; // YYYY-MM-DD (Asia/Jakarta)
  startTime: string; // HH:mm (Asia/Jakarta)
  endTime: string; // HH:mm (Asia/Jakarta)
  scheduledStartAt?: string; // ISO string with +07:00
  status: SessionStatus;
  labName?: string;
  locationName?: string;
  labLatitude?: number;
  labLongitude?: number;
  radiusMeters?: number;
  maxAccuracyMeters?: number;
  gracePeriodMinutes?: number;
  lateFineAmount?: number;
  isDemo?: boolean;
  labType?: 'regular' | 'demo';
  policySnapshot?: SessionPolicySnapshot;
  createdAt: string;
  updatedAt: string;
};

export type PracticalSession = {
  id: string;
  practicalName: string;
  className: string;
  date: string;
  startTime: string;
  endTime: string;
  status: SessionStatus;
  classId?: string;
  courseId?: string;
  labId?: string;
  assistantUid?: string;
  labName?: string;
  labLatitude?: number;
  labLongitude?: number;
  radiusMeters?: number;
  maxAccuracyMeters?: number;
  gracePeriodMinutes?: number;
  lateFineAmount?: number;
};

export type AttendanceStatusType = 'present' | 'excused_absence';
export type PunctualityStatusType = 'on_time' | 'late' | 'excused';

export type AttendanceRecord = {
  id: string;
  sessionId: string;
  courseId?: string;
  labId?: string;
  studentUid?: string;
  studentName: string;
  studentEmail?: string;
  studentId: string;
  attendanceTime: string;
  status?: 'hadir' | 'excused_absence';
  attendanceStatus?: AttendanceStatusType;
  punctualityStatus?: PunctualityStatusType;
  lateDurationSeconds?: number;
  gracePeriodMinutes?: number;
  fineAmountSnapshot?: number;
  checkedInAt?: string;
  distanceMeters?: number;
  locationAccuracyMeters?: number;
  locationValidated?: boolean;
  radiusMeters?: number;
  isDemo?: boolean;
  labType?: 'regular' | 'demo';
  timestamp?: string;
};

export type LeaveStatus = 'pending' | 'approved' | 'rejected';
export type AIStatus = 'pending' | 'success' | 'failed' | 'unavailable' | 'not_available';

export type LeaveRequest = {
  id: string;
  sessionId: string;
  classId: string;
  courseId?: string;
  labId?: string;
  practicumName: string;
  className: string;
  studentUid: string;
  studentName: string;
  studentEmail: string;
  sessionDate: string;
  reason: string;
  status: LeaveStatus;
  submittedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewNotes?: string;
  aiCategory?: string;
  aiConfidence?: number;
  aiStatus?: AIStatus;
  aiExplanation?: string;
};

export type BillStatus = 'unpaid' | 'paid' | 'void';

export type FineBill = {
  id: string; // Deterministic: bill_{sessionId}_{studentUid}
  studentUid: string;
  studentName: string;
  studentEmail: string;
  studentNim?: string;
  sessionId: string;
  attendanceId: string;
  courseId: string;
  labId: string;
  practicumName: string;
  labName: string;
  sessionDate: string;
  lateDurationSeconds: number;
  gracePeriodMinutes: number;
  amount: number; // Integer Rupiah
  status: BillStatus;
  activeOrderId?: string | null;
  paidAt?: string | null;
  paidOrderId?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PaymentUiStatus = 'pending' | 'success' | 'failed';

export type PaymentAttempt = {
  id: string; // orderId
  orderId: string;
  billId: string;
  studentUid: string;
  studentName?: string;
  courseId: string;
  labId: string;
  labName?: string;
  sessionId: string;
  practicumName?: string;
  sessionDate?: string;
  amount: number; // Integer Rupiah
  gateway: 'midtrans_sandbox';
  snapToken?: string;
  redirectUrl?: string;
  status: PaymentUiStatus;
  midtransTransactionStatus?: string;
  midtransTransactionId?: string;
  fraudStatus?: string;
  paymentType?: string;
  settlementTime?: string | null;
  failureReason?: string | null;
  refunded?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type NotificationType =
  | 'bill_created'
  | 'payment_pending'
  | 'payment_success'
  | 'payment_failed'
  | 'session_created'
  | 'session_updated'
  | 'session_cancelled'
  | 'attendance_opened'
  | 'attendance_closed'
  | 'leave_submitted'
  | 'leave_reviewed'
  | 'lab_assigned'
  | 'distribution_changed'
  | 'booking_changed';

export type AppNotification = {
  id: string; // Deterministic event ID
  recipientUid: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  billId?: string;
  paymentId?: string;
  sessionId?: string;
  labId?: string;
  createdAt: string;
  readAt?: string | null;
  isRead: boolean;
};

export type AuditLog = {
  id: string;
  actorUid: string;
  actorRole: CanonicalRole | 'system_webhook';
  action: string;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown>;
  createdAt: string;
};

export type SessionRecap = {
  sessionId: string;
  totalStudents: number;
  presentCount: number;
  onTimeCount?: number;
  lateCount?: number;
  leaveApprovedCount: number;
  absentCount: number;
};
