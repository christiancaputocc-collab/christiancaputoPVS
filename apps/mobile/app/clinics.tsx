import { Redirect } from 'expo-router';

/** PVS-027: Clinics merged into Clinic settings; an old link lands there (desktop-only on the phone). */
export default function ClinicsOnPhone() {
  return <Redirect href="/settings" />;
}
