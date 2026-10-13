import { redirect } from 'next/navigation';

/** PVS-027: Clinics merged into Clinic settings (current clinic). Old links land there. */
export default function ClinicsPage() {
  redirect('/app/settings');
}
