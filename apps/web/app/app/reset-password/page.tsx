import { ResetForm } from './ResetForm';

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  return <ResetForm tokenHash={sp.token_hash ?? ''} email={sp.email ?? ''} />;
}
