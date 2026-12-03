import { MessageCircleIcon as MessageCircle } from './StoreIcons';
import { useLanguage } from '../lib/i18n';

interface WhatsAppChatButtonProps {
  whatsappPhone?: string;
  businessName?: string;
}

export function normalizeWhatsAppDigits(raw?: string): string {
  if (!raw) return '';
  const digits = raw.replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('+')) return digits.slice(1);
  if (digits.startsWith('0') && digits.length >= 10) {
    return `255${digits.slice(1)}`;
  }
  return digits.replace(/^\+/, '');
}

export function WhatsAppChatButton({
  whatsappPhone,
  businessName,
}: WhatsAppChatButtonProps) {
  const { tr } = useLanguage();
  const digits = normalizeWhatsAppDigits(whatsappPhone);
  if (!digits) return null;

  const text = tr(
    `Habari ${businessName || 'AgizaFlow Botanicals'}, ningependa kuwasiliana na msimamizi moja kwa moja kuhusu bidhaa au oda yangu.`,
    `Hello ${businessName || 'AgizaFlow Botanicals'}, I would like to chat directly with the admin regarding your products or my order.`
  );
  const href = `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={tr(
        'Chat na msimamizi moja kwa moja kupitia WhatsApp',
        'Chat directly with admin on WhatsApp'
      )}
      className="fixed bottom-3.5 right-3.5 sm:bottom-5 sm:right-5 z-40 inline-flex items-center gap-2 rounded-full bg-[#15803D] px-3.5 py-2.5 sm:px-4 sm:py-3 text-xs sm:text-sm font-semibold text-white shadow-lg hover:bg-[#166534] transition-colors border border-emerald-900/20"
    >
      <MessageCircle className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" />
      <span className="sm:hidden">Chat WhatsApp</span>
      <span className="hidden sm:inline">
        {tr('Chat WhatsApp (Msimamizi)', 'Chat WhatsApp (Admin)')}
      </span>
    </a>
  );
}
