import { MessageCircle } from 'lucide-react';
import { buildWhatsAppUrl } from '../lib/format';

interface WhatsAppFabProps {
  phone: string | null | undefined;
  sedeName: string;
  hasCartBar: boolean;
}

export function WhatsAppFab({ phone, sedeName, hasCartBar }: WhatsAppFabProps) {
  const url = buildWhatsAppUrl(
    phone,
    `¡Hola ${sedeName}! Tengo una consulta sobre el menú.`
  );

  if (!url) return null;

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Escribir a ${sedeName} por WhatsApp`}
      className={`fixed right-4 z-30 flex h-13 w-13 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg shadow-emerald-900/20 transition-all hover:brightness-95 active:scale-95 ${
        hasCartBar ? 'bottom-24' : 'bottom-5'
      }`}
    >
      <MessageCircle className="h-6 w-6 fill-current" />
    </a>
  );
}
