import { isSupabaseConfigured, supabase } from './supabase';

export function trackEvent(
  name: string,
  props: Record<string, string | number | boolean | null> = {}
): void {
  if (!isSupabaseConfigured) return;
  void supabase
    .rpc('track_event', {
      p_name: name,
      p_props: props,
    })
    .then(
      () => {},
      () => {}
    );
}
