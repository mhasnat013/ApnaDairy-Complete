// Shared TypeScript models for the farmer portal.
export type VerificationStatus = 'INCOMPLETE' | 'SUBMITTED' | 'PENDING' | 'APPROVED' | 'REJECTED';
export type OfferStatus = 'PENDING' | 'ACCEPTED' | 'REFUSED' | 'PURCHASE_PENDING' | 'COMPLETED' | 'EXPIRED';
export type RequestStatus = 'SENT' | 'VIEWED' | 'TESTING' | 'OFFERED' | 'CLOSED';

export interface Farmer {
  id: string; name: string; phone: string;
  farmName: string; village: string; city: string;
  animalCount: number; verificationStatus: VerificationStatus;
  profilePhotoUrl?: string | null;
}

export interface Manager {
  id: string; name: string; shopName: string; phone: string; distanceKm: number;
}

export type AiDecision = 'accept' | 'process_soon' | 'hold' | 'retest' | 'reject';

export interface MilkRequest {
  id: string; litres: number; managerId: string; managerName: string;
  status: RequestStatus; createdAt: string;
  aiDecision?: AiDecision | null; payment?: string | null;
  totalAmount?: number | null; freshnessScore?: number | null;
}

export interface Offer {
  id: string; requestId: string; managerName: string; litres: number;
  temperature: number; ph: number; tds: number; ec: number;
  aiScore: number; aiCategory: 'A' | 'B' | 'C';
  pricePerLitre: number; totalAmount: number;
  status: OfferStatus; expiresAt: string;
  // Aqsa web parity: real IoT/AI fields when the backend returns them.
  aiDecision?: AiDecision | null; quality?: string | null;
  adulterationRisk?: string | null; spoilageRisk?: string | null;
  freshnessHours?: number | null; deviceSerial?: string | null;
  payment?: string | null;
}

export interface Payment {
  id: string; purchaseRef: string; litres: number; ratePerLitre: number;
  amount: number; method: string; status: 'PAID' | 'PENDING' | 'PARTIALLY_PAID';
  date: string;
}

export interface ActivityItem {
  id: string; title: string; detail: string; date: string; status: 'ok' | 'wait' | 'info';
}

export interface AppNotification {
  id: string; title: string; message: string; type: string; date: string; read: boolean;
}

export interface Complaint {
  id: string; category: string; message: string; status: 'OPEN' | 'IN_REVIEW' | 'RESOLVED';
  date: string; adminReply?: string;
}
