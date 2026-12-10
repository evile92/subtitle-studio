'use client';

import React from 'react';
import { X, ShieldCheck, Lock, Server, Trash2 } from 'lucide-react';
import { useApp } from '@/context/AppContext';

interface PrivacyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PrivacyModal({ isOpen, onClose }: PrivacyModalProps) {
  const { uiLang } = useApp();
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-lg bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
            </div>
            <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50">
              {uiLang === 'ar'
                ? 'إشعار الخصوصية وأمن البيانات'
                : 'Privacy, Security & Data Processing Notice'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
          <div className="flex items-start gap-3">
            <Server className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" strokeWidth={1.75} />
            <div>
              <p className="font-bold text-zinc-900 dark:text-zinc-50">
                {uiLang === 'ar'
                  ? 'كيف تتم معالجة ملفات الترجمة؟'
                  : 'How Subtitle Content is Processed'}
              </p>
              <p className="mt-0.5">
                {uiLang === 'ar'
                  ? 'يتم تحليل ملف الترجمة (.SRT) محلياً على الخادم ثم يُرسل محتوى الحوار فقط عبر اتصال مشفر (HTTPS) إلى مزود الذكاء الاصطناعي الذي قمت بإعداده (مثل Google Gemini أو OpenAI أو Anthropic أو خادم محلي) لغرض التحليل السياقي والترجمة فقط. لا يتم إرسال ملفاتك إلى أي جهات خارجية غير ذات صلة.'
                  : 'Uploaded .SRT files are validated and parsed on your application server. Dialogue segments are transmitted over encrypted HTTPS solely to your configured AI model provider (Google Gemini, OpenAI, Anthropic, or your local/custom LLM) to perform contextual analysis and translation. Subtitle files are never shared with unrelated third-party services.'}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" strokeWidth={1.75} />
            <div>
              <p className="font-bold text-zinc-900 dark:text-zinc-50">
                {uiLang === 'ar'
                  ? 'حماية مفاتيح API ونظام الاستخدام الشخصي (BYOK)'
                  : 'Private BYOK (Bring Your Own Key) Protection'}
              </p>
              <p className="mt-0.5">
                {uiLang === 'ar'
                  ? 'تُحفظ مفاتيح API في متصفحك الشخصي فقط، وتُرسل بشكل مؤقت في الذاكرة لتنفيذ طلبات ترجمتك الشخصية دون تخزينها على الخادم أو مشاركتها مع أي شخص آخر، مما يحمي رصيدك ويضمن خصوصيتك الكاملة.'
                  : 'API keys are stored safely in your own browser (localStorage) and passed transiently in memory solely to process your translation jobs. Keys are never logged or stored on the server, guaranteeing personal billing isolation and privacy.'}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <Trash2 className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" strokeWidth={1.75} />
            <div>
              <p className="font-bold text-zinc-900 dark:text-zinc-50">
                {uiLang === 'ar'
                  ? 'سياسة الاحتفاظ المؤقت والحذف التلقائي'
                  : 'Temporary Job Storage & Automatic Retention Cleanup'}
              </p>
              <p className="mt-0.5">
                {uiLang === 'ar'
                  ? 'تُحفظ حالة المهام محلياً لتمكينك من استئناف الترجمة عند انقطاع الاتصال، ويتم حذف المهام المؤقتة تلقائياً بعد انتهاء فترة الاحتفاظ المحددة (48 ساعة افتراضياً)، كما يمكنك حذف أي مهمة فوراً بضغطة زر.'
                  : 'Translation jobs are checkpointed locally so interrupted batches can be resumed without data loss. Temporary job files are automatically purged after the retention period (48 hours by default), and you can delete any job immediately from the Recent Jobs panel.'}
              </p>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-zinc-950 transition-colors"
          >
            {uiLang === 'ar' ? 'فهمت ذلك' : 'Understood'}
          </button>
        </div>
      </div>
    </div>
  );
}
