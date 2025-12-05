import { GoogleGenAI, Type, Schema } from "@google/genai";
import { AnalysisResult } from "../types";

// Initialize the client
// CRITICAL: process.env.API_KEY is automatically injected.
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

const analysisSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    count: {
      type: Type.INTEGER,
      description: "O número total de caixas/itens detectados.",
    },
    detected_items: {
      type: Type.ARRAY,
      description: "Lista de objetos detectados com suas caixas delimitadoras.",
      items: {
        type: Type.OBJECT,
        properties: {
          box_2d: {
            type: Type.ARRAY,
            description: "Caixa delimitadora do item [ymin, xmin, ymax, xmax] em coordenadas normalizadas (0.0-1.0).",
            items: { type: Type.NUMBER }
          },
          label: { type: Type.STRING, description: "Rótulo curto do item (ex: 'Caixa')." }
        }
      }
    },
    item_name: {
      type: Type.STRING,
      description: "Nome do material identificado.",
    },
    description: {
      type: Type.STRING,
      description: "Breve descrição técnica.",
    },
    confidence_level: {
      type: Type.STRING,
      enum: ["Alto", "Médio", "Baixo"],
    },
    category_suggestion: {
      type: Type.STRING,
    },
  },
  required: ["count", "detected_items", "item_name", "description", "confidence_level", "category_suggestion"],
};

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Helper for simulation
const generateSimulationData = (): AnalysisResult => {
  const count = Math.floor(Math.random() * 8) + 4; 
  const items = [];
  const rows = Math.ceil(Math.sqrt(count));
  const cols = Math.ceil(count / rows);
  
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (items.length < count) {
        // Mock bounding boxes
        const ymin = 0.2 + (r * 0.15);
        const xmin = 0.2 + (c * 0.15);
        items.push({
           box_2d: [ymin, xmin, ymin + 0.1, xmin + 0.1] as [number, number, number, number],
           label: "Simulação"
        });
      }
    }
  }
  
  return {
    count: count,
    item_name: "Simulação (Cota Excedida)",
    description: "Cota de API excedida. Dados simulados.",
    confidence_level: "Médio",
    category_suggestion: "Logística",
    detected_items: items
  };
};

export const analyzeImageForCount = async (base64Image: string, referenceImage?: string): Promise<AnalysisResult> => {
  const MAX_RETRIES = 2; 
  let lastError: any;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const cleanBase64 = base64Image.replace(/^data:image\/(png|jpeg|jpg|webp);base64,/, "");
      
      const parts: any[] = [
        {
          inlineData: {
            mimeType: "image/jpeg",
            data: cleanBase64,
          },
        }
      ];

      // CRITICAL UPDATE: Prompt focused on "Dimension matching" and "Full Scan"
      let promptText = `
TAREFA: SCANNER DE INVENTÁRIO (MATCH VISUAL).

INSTRUÇÃO VISUAL (PADRÃO DE REFERÊNCIA):
1. Analise o "Recorte de Referência" fornecido. Ele define o FORMATO ÚNICO do item a ser contado.
2. Ignore qualquer outro objeto na imagem que não seja visualmente idêntico a este formato de referência.
3. Varra a Imagem Principal e desenhe uma caixa delimitadora (bounding box) para cada ocorrência encontrada.

REGRAS DE CONTAGEM:
- Separação: Se os itens estiverem empilhados (grid), separe-os individualmente.
- Precisão: Conte um a um. Se houver 12 itens, retorne 12 caixas.
- Exclusividade: Se a referência é uma caixa pequena, não conte a caixa grande. Se é um parafuso, não conte a porca.

SAÍDA:
- Retorne a lista "detected_items" com as coordenadas [ymin, xmin, ymax, xmax] para CADA item idêntico ao modelo.
`;

      if (referenceImage) {
        const cleanReference = referenceImage.replace(/^data:image\/(png|jpeg|jpg|webp);base64,/, "");
        parts.push({
          inlineData: {
            mimeType: "image/jpeg",
            data: cleanReference,
          }
        });
      } else {
        promptText += "\n\nNOTA: Nenhum recorte fornecido. Conte o item mais repetitivo e proeminente na imagem (ex: caixas, sacos).";
      }

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: {
          parts: [
            ...parts,
            { text: promptText }
          ],
        },
        config: {
          responseMimeType: "application/json",
          responseSchema: analysisSchema,
          temperature: 0.1, // Low temperature for consistency
        },
      });

      const textResponse = response.text;
      if (!textResponse) throw new Error("Sem resposta da IA.");

      const result = JSON.parse(textResponse) as AnalysisResult;
      
      // Safety check
      if (!result.detected_items) result.detected_items = [];
      result.count = result.detected_items.length;

      return result;

    } catch (error: any) {
      lastError = error;
      const errorStr = error.toString();
      
      const isQuotaError = error.status === 429 || errorStr.includes('429') || errorStr.includes('RESOURCE_EXHAUSTED') || errorStr.includes('quota');
      
      if (isQuotaError) {
        console.warn("API Quota Exceeded. Returning simulation data.");
        return generateSimulationData();
      }

      console.error(`Attempt ${attempt} failed:`, error);
      if (attempt < MAX_RETRIES) {
        await delay(1500 * attempt);
        continue;
      }
      break;
    }
  }

  if (lastError) {
     const errorStr = lastError.toString();
     if (errorStr.includes('429') || errorStr.includes('RESOURCE_EXHAUSTED')) {
         return generateSimulationData();
     }
     throw new Error(lastError.message || "Falha na análise.");
  }
  
  throw new Error("Erro desconhecido.");
};