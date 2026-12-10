import { useCallback } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { getSessionId } from '../lib/session';
import type { AnalyticsEventName } from '../types/database';

interface TrackParams {
  sedeId: string;
  eventName: AnalyticsEventName;
  productId?: string | null;
  orderId?: string | null;
  metadata?: Record<string, unknown>;
}

export function useAnalytics() {
  const trackEvent = useCallback(
    ({
      sedeId,
      eventName,
      productId = null,
      orderId = null,
      metadata,
    }: TrackParams) => {
      if (!isSupabaseConfigured || !sedeId) return;

      const sessionId = getSessionId();

      void supabase
        .from('analytics_events')
        .insert({
          sede_id: sedeId,
          session_id: sessionId,
          event_name: eventName,
          product_id: productId,
          order_id: orderId,
          metadata: metadata ?? {},
        })
        .then(({ error }) => {
          if (error) {
            console.error(error.message, error.details);
          }
        });
    },
    []
  );

  return { trackEvent };
}
