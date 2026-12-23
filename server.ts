import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const SUPPLIER_INVOICE_SCHEMA = {
  type: 'object',
  properties: {
    supplierName: { type: 'string', description: 'اسم المورد أو الشركة كما يظهر في الفاتورة' },
    supplierPhone: { type: 'string', description: 'رقم هاتف المورد إن وُجد' },
    invoiceNumber: { type: 'string', description: 'رقم الفاتورة إن وُجد' },
    invoiceDate: { type: 'string', description: 'تاريخ الفاتورة بصيغة YYYY-MM-DD إن أمكن' },
    currency: { type: 'string', description: 'العملة مثل ج.م أو ر.س أو $ أو EGP أو SAR' },
    discount: { type: 'number', description: 'قيمة الخصم الإجمالي إن وُجدت' },
    taxAmount: { type: 'number', description: 'قيمة الضريبة إن وُجدت' },
    total: { type: 'number', description: 'الإجمالي النهائي للفاتورة' },
    notes: { type: 'string', description: 'ملاحظات مهمة مثل شروط السداد أو الضمان' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'اسم الصنف أو قطعة الغيار' },
          sku: { type: 'string', description: 'كود أو باركود الصنف إن وُجد (أحرف إنجليزية وأرقام فقط)' },
          category: {
            type: 'string',
            description:
              'صنّف كل صنف إلى أحد التصنيفات التالية فقط: صيانة وقطع غيار، موبايلات، جرابات وكفرات، شواحن وكابلات، سماعات وإيربودز، اسكرينات وحماية، باور بانك، أخرى',
          },
          quantity: { type: 'number', description: 'الكمية المشتراة' },
          unitCost: { type: 'number', description: 'سعر الوحدة (التكلفة)' },
          suggestedPrice: {
            type: 'number',
            description: 'سعر بيع مقترح للقطعة (حوالي 25% أعلى من التكلفة إن لم يُذكر سعر بيع)',
          },
        },
        required: ['name', 'quantity', 'unitCost', 'category'],
      },
    },
  },
  required: ['supplierName', 'items'],
};

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function normalizeCurrency(raw: string): string {
  const v = (raw || '').trim().toUpperCase();
  if (!v) return 'ج.م';
  if (v.includes('EGP') || v.includes('ج.م') || v.includes('جنيه') || v.includes('LE') || v.includes('L.E')) {
    return 'ج.م';
  }
  if (v.includes('SAR') || v.includes('SR') || v.includes('ر.س') || v.includes('ريال')) {
    return 'ر.س';
  }
  if (v.includes('AED') || v.includes('د.إ') || v.includes('درهم')) {
    return 'د.إ';
  }
  if (v.includes('KWD') || v.includes('د.ك')) return 'د.ك';
  if (v.includes('JOD') || v.includes('د.أ')) return 'د.أ';
  if (v.includes('QAR') || v.includes('ر.ق')) return 'ر.ق';
  if (v.includes('USD') || v.includes('$')) return '$';
  if (v.includes('EUR') || v.includes('€')) return '€';
  return raw.trim().slice(0, 12);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.post('/api/parse-supplier-invoice', async (req, res) => {
    try {
      const body = req.body as {
        dataBase64?: unknown;
        mimeType?: unknown;
        fileName?: unknown;
      };
      const rawBase64 = typeof body?.dataBase64 === 'string' ? body.dataBase64.trim() : '';
      const rawMime = typeof body?.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
      const fileName = typeof body?.fileName === 'string' ? body.fileName.trim() : 'invoice.pdf';

      if (!rawBase64) {
        res.status(400).json({ error: 'لم يتم إرفاق محتوى الملف.' });
        return;
      }

      const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
        res.status(400).json({
          error: 'صيغة الملف غير مدعومة. يرجى رفع ملف PDF أو صورة (JPG / PNG / WebP).',
        });
        return;
      }

      // Limit decoded file size to ~16 MB
      if (rawBase64.length > 22 * 1024 * 1024) {
        res.status(413).json({
          error: 'حجم الملف كبير جداً. يرجى رفع ملف أقل من 15 ميجابايت.',
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'خدمة تحليل فواتير PDF غير مفعّلة حالياً. تحقق من إعداد مفتاح الخدمة في Settings > Secrets أو أدخل الفاتورة يدوياً.',
        });
        return;
      }

      const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',')[1] : rawBase64;
      const isPdf = normalizedMime === 'application/pdf';

      const prompt = [
        'أنت خبير محاسبة لمحل موبايلات وإكسسوارات وصيانة (Abo Mohamed Store).',
        'استخرج جميع بيانات فاتورة المورد المرفقة بدقة (سواء كانت بالعربية أو الإنجليزية أو مختلطة، رقمية أو مصوّرة).',
        'التزم بالآتي:',
        '- استخرج كل صف/صنف في الجدول بدقة مع الكمية وسعر الوحدة.',
        '- إذا كان الصنف شاشة، بطارية، فلاتة، بوردة، سوكيت شحن، جرس، كاميرا، باغة، ظهر، آيسي أو قطعة غيار فصنّفه كـ "صيانة وقطع غيار".',
        '- استخرج رقم الفاتورة واسم المورد وتاريخ الفاتورة بصيغة YYYY-MM-DD إن وُجد.',
        '- إذا لم تجد قيمة الخصم أو الضريبة اجعلها 0.',
        '- أعد JSON مطابق للـ schema تماماً.',
        `اسم الملف: ${fileName}`,
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          isPdf
            ? {
                type: 'document',
                mime_type: 'application/pdf',
                data: cleanBase64,
              }
            : {
                type: 'image',
                mime_type: normalizedMime,
                data: cleanBase64,
              },
          {
            type: 'text',
            text: prompt,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: SUPPLIER_INVOICE_SCHEMA,
        },
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim() || '';
      if (!rawText) {
        res.status(502).json({
          error: 'لم يتمكن المحلل من قراءة محتوى الفاتورة. تأكد من وضوح الملف أو أدخل البيانات يدوياً.',
        });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        const start = rawText.indexOf('{');
        const end = rawText.lastIndexOf('}');
        if (start >= 0 && end > start) {
          parsed = JSON.parse(rawText.slice(start, end + 1)) as Record<string, unknown>;
        } else {
          throw new Error('Invalid JSON response');
        }
      }

      const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
      const items = rawItems
        .map((item) => {
          const obj = (item || {}) as Record<string, unknown>;
          const name = String(obj.name || '').trim().slice(0, 100);
          if (!name) return null;
          const quantity = Math.max(0.01, Number(obj.quantity) || 1);
          const unitCost = Math.max(0, Number(obj.unitCost) || 0);
          const rawSuggested = Number(obj.suggestedPrice);
          const suggestedPrice =
            Number.isFinite(rawSuggested) && rawSuggested > 0
              ? Math.round(rawSuggested * 100) / 100
              : Math.round(unitCost * 1.25 * 100) / 100;
          const sku = typeof obj.sku === 'string' ? obj.sku.trim().slice(0, 40) : '';
          const category = String(obj.category || 'صيانة وقطع غيار').trim().slice(0, 50);
          return {
            name,
            sku,
            category,
            quantity,
            unitCost,
            suggestedPrice,
            total: Math.round(quantity * unitCost * 100) / 100,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .slice(0, 50);

      const rawDate = typeof parsed.invoiceDate === 'string' ? parsed.invoiceDate.trim() : '';
      const validDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
        ? rawDate
        : new Date().toISOString().slice(0, 10);

      const discount = Math.max(0, Number(parsed.discount) || 0);
      const taxAmount = Math.max(0, Number(parsed.taxAmount) || 0);
      const subtotal = items.reduce((s, i) => s + i.total, 0);
      const rawTotal = Number(parsed.total);
      const total =
        Number.isFinite(rawTotal) && rawTotal > 0
          ? rawTotal
          : Math.max(0, subtotal - discount + taxAmount);

      res.json({
        supplierName: String(parsed.supplierName || '').trim().slice(0, 120) || 'مورد غير محدد',
        supplierPhone: String(parsed.supplierPhone || '').trim().slice(0, 30),
        invoiceNumber: String(parsed.invoiceNumber || '').trim().slice(0, 32),
        invoiceDate: validDate,
        currency: normalizeCurrency(String(parsed.currency || 'ج.م')),
        discount,
        taxAmount,
        subtotal: Math.round(subtotal * 100) / 100,
        total: Math.round(total * 100) / 100,
        notes: String(parsed.notes || '').trim().slice(0, 300),
        items,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      const statusCode =
        msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
          ? 429
          : msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')
            ? 403
            : 500;
      console.error('Supplier PDF parse error:', msg);
      res.status(statusCode).json({
        error:
          statusCode === 429
            ? 'تم تجاوز حد الطلبات مؤقتاً. انتظر قليلاً وأعد المحاولة أو أدخل البيانات يدوياً.'
            : statusCode === 403
              ? 'مفتاح الخدمة غير صالح أو لا يملك الصلاحية. تحقق من لوحة Settings > Secrets.'
              : 'تعذّر قراءة الفاتورة حالياً. تأكد من أن الملف واضح وغير محمي بكلمة مرور، أو أدخل البيانات يدوياً.',
      });
    }
  });

  const httpServer = http.createServer(app);

  if (!isProduction) {
    // HMR is disabled in this environment (hmr: false, ws: false).
    // Serve a compatible no-op @vite/client stub so the browser loads styles
    // and modules normally without opening a failing HMR WebSocket.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(
        [
          'export function createHotContext() {',
          '  return { accept() {}, dispose() {}, prune() {}, invalidate() {}, on() {}, off() {}, send() {}, data: {} };',
          '}',
          'export function injectQuery(url) { return url; }',
          'const styleSheets = new Map();',
          'export function updateStyle(id, content) {',
          '  let style = styleSheets.get(id);',
          '  if (!style) {',
          '    style = document.createElement("style");',
          '    style.setAttribute("type", "text/css");',
          '    style.setAttribute("data-vite-dev-id", id);',
          '    document.head.appendChild(style);',
          '    styleSheets.set(id, style);',
          '  }',
          '  style.textContent = content;',
          '}',
          'export function removeStyle(id) {',
          '  const style = styleSheets.get(id);',
          '  if (style) { style.remove(); styleSheets.delete(id); }',
          '}',
          'export class ErrorOverlay extends HTMLElement {}',
        ].join('\n')
      );
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Abo Mohamed Store server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
