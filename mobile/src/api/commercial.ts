import api from './client';

export type CommercialInvoice = {
  id: string;
  invoice_number: string;
  status: string;
  currency: string;
  total_minor: string | number;
  amount_paid_minor: string | number;
  credited_minor: string | number;
  due_at?: string | null;
  created_at?: string;
};

export type CommercialCreditNote = {
  id:string;credit_note_number:string;invoice_id:string;invoice_number:string;
  amount_minor:string|number;currency:string;reason:string;created_at?:string;pdf_available?:boolean;
};
export type CommercialPayment = {
  id: string;
  invoice_id: string;
  provider: string;
  status: string;
  amount_minor: string | number;
  currency: string;
  provider_reference?: string | null;
  created_at?: string;
};

function unwrap<T>(payload: any): T {
  return (payload && Object.prototype.hasOwnProperty.call(payload, 'data') ? payload.data : payload) as T;
}

export const commercialApi = {
  async getSubscription(): Promise<any> {
    const response = await api.get('/commercial/organization/subscription');
    return unwrap(response.data);
  },
  async getPlans(): Promise<any[]> {
    const response = await api.get('/commercial/organization/plans');
    return unwrap<any[]>(response.data) || [];
  },
  async getInvoices(): Promise<CommercialInvoice[]> {
    const response = await api.get('/commercial/organization/invoices');
    return unwrap<CommercialInvoice[]>(response.data) || [];
  },
  async getPayments(): Promise<CommercialPayment[]> {
    const response = await api.get('/commercial/organization/payments');
    return unwrap<CommercialPayment[]>(response.data) || [];
  },
  async getCreditNotes():Promise<CommercialCreditNote[]> {
    const response=await api.get('/commercial/organization/credit-notes');
    return unwrap<CommercialCreditNote[]>(response.data)||[];
  },
  async refreshPayment(paymentId:string):Promise<any> {
    const response=await api.post(`/commercial/organization/payments/${paymentId}/refresh`);
    return unwrap(response.data);
  },
  async getInvoicePdf(invoiceId:string):Promise<ArrayBuffer> {
    const response=await api.get(`/commercial/organization/invoices/${invoiceId}/pdf`,{responseType:'arraybuffer'});
    return response.data as ArrayBuffer;
  },
  async getCreditNotePdf(creditNoteId:string):Promise<ArrayBuffer> {
    const response=await api.get(`/commercial/organization/credit-notes/${creditNoteId}/pdf`,{responseType:'arraybuffer'});
    return response.data as ArrayBuffer;
  },
  async getBillingProfile(): Promise<any> {
    const response = await api.get('/commercial/organization/billing-profile');
    return unwrap(response.data);
  },
  async updateBillingProfile(body: {
    legalName?: string;
    billingEmail?: string;
    phone?: string;
    address?: Record<string, unknown>;
    taxIdentifier?: string;
  }): Promise<any> {
    const response = await api.put('/commercial/organization/billing-profile', body);
    return unwrap(response.data);
  },
  async createCheckout(invoiceId: string, idempotencyKey: string, provider:"sandbox"|"mpesa"|"stripe"="sandbox", phone?:string): Promise<any> {
    const response = await api.post('/commercial/organization/checkout', {
      invoiceId,provider,phone,idempotencyKey,
    });
    return unwrap(response.data);
  },
};
