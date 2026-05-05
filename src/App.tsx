import { useState, ChangeEvent, useRef, useEffect } from 'react';
import Markdown from 'react-markdown';
import { BookOpen, Sparkles, Copy, CheckCircle, RefreshCw, User, Leaf, PenTool, Home, Library, Check, Bookmark, ArrowRight, BookMarked, Calendar } from 'lucide-react';
import { GoogleGenAI } from '@google/genai';
import { signInWithPopup, signOut, onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { collection, query, orderBy, onSnapshot, setDoc, doc, serverTimestamp } from 'firebase/firestore';
import { auth, googleProvider, db, handleFirestoreError, OperationType } from './lib/firebase';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const STYLES = ['Clássico', 'Contemporâneo', 'Fantástico', 'Realista', 'Minimalista'];
const TONES = [
  { id: 'Inspirador', label: 'Inspirador', sub: 'Luz e Esperança', image: 'https://images.unsplash.com/photo-1448375240586-882707db888b?q=80&w=400&fit=crop' },
  { id: 'Misterioso', label: 'Misterioso', sub: 'Suspense', image: 'https://images.unsplash.com/photo-1516979187457-637abb4f9353?q=80&w=400&fit=crop' },
  { id: 'Humorístico', label: 'Humorístico', sub: 'Descontração', image: 'https://images.unsplash.com/photo-1544717305-2782549b5136?q=80&w=400&fit=crop' },
  { id: 'Reflexivo', label: 'Reflexivo', sub: 'Pensamento', image: 'https://images.unsplash.com/photo-1493612276216-ee3925520721?q=80&w=400&fit=crop' },
  { id: 'Aventureiro', label: 'Aventureiro', sub: 'Jornada', image: 'https://images.unsplash.com/photo-1501555088652-021faa106b9b?q=80&w=400&fit=crop' }
];

const LENGTHS = [
  { id: 'Curto', label: 'Curto', desc: '1-2 parágrafos' },
  { id: 'Médio', label: 'Médio', desc: '3-5 parágrafos' },
  { id: 'Longo', label: 'Longo', desc: '5+ parágrafos' }
];

const TEXT_SUBTYPES = {
  'Narrativo': ['Conto', 'Fábula', 'Lenda', 'Crônica'],
  'Poético': ['Poema', 'Prosa Poética', 'Haiku']
};

const AGE_GROUPS = ['6-8', '9-11', '12-14', '15+'];

type ViewState = 'home' | 'create' | 'library';

interface SavedText {
  id: string;
  content: string;
  category: string;
  type: string;
  date: string;
}

export default function App() {
  const [currentView, setCurrentView] = useState<ViewState>('home');
  
  const [textCategory, setTextCategory] = useState<'Narrativo' | 'Poético'>('Narrativo');
  const [textType, setTextType] = useState(TEXT_SUBTYPES['Narrativo'][0]);
  const [style, setStyle] = useState(STYLES[0]);
  const [tone, setTone] = useState(TONES[0].id);
  const [ageValue, setAgeValue] = useState('1');
  const [lengthId, setLengthId] = useState(LENGTHS[0].id);
  const [customInstructions, setCustomInstructions] = useState('');

  const [generatedText, setGeneratedText] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  
  const [synopsis, setSynopsis] = useState('');
  const [isGeneratingSynopsis, setIsGeneratingSynopsis] = useState(false);
  
  const [savedTexts, setSavedTexts] = useState<SavedText[]>([]);
  const [selectedText, setSelectedText] = useState<SavedText | null>(null);

  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) {
      setSavedTexts([]);
      return;
    }
    const q = query(
      collection(db, 'users', user.uid, 'savedTexts'),
      orderBy('createdAt', 'desc')
    );
    const unsub = onSnapshot(q, (snapshot) => {
      const texts: SavedText[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        texts.push({
          id: docSnap.id,
          content: data.content,
          category: data.category,
          type: data.type,
          date: data.date,
        });
      });
      setSavedTexts(texts);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `users/${user.uid}/savedTexts`);
    });
    return () => unsub();
  }, [user]);

  const handleLogin = () => {
    setIsAuthModalOpen(true);
  };

  const previewRef = useRef<HTMLDivElement>(null);

  const getAgeLabel = (val: string) => {
    return AGE_GROUPS[parseInt(val, 10)] + " anos";
  };

  const generateLitararyText = async () => {
    setIsGenerating(true);
    setGeneratedText('');
    setCopied(false);
    setSaved(false);
    setSynopsis('');

    try {
      const prompt = `Gere um texto literário em português para ser lido no início de uma aula.
      
Parâmetros:
- Gênero Literário: ${textCategory}
- Tipo: ${textType}
- Estilo de Escrita: ${style}
- Tom: ${tone}
- Comprimento: ${lengthId}
- Faixa Etária alvo: ${getAgeLabel(ageValue)}
${customInstructions ? `- Instruções Adicionais: ${customInstructions}` : ''}

INSTRUÇÃO CRÍTICA:
Diretrizes de Geração e Formatação de Texto:
1. Linguagem Acessível: O texto deve ser gerado com linguagem simples, clara e direta, adequada à faixa etária alvo, evitando jargões complexos ou estruturas frasais excessivamente elaboradas. Reflita o estilo ("${style}") e tom ("${tone}") escolhidos sem perder a acessibilidade.
2. Formatação de Texto Poético: Cada verso deve ser apresentado em uma linha separada. As rimas devem ser criativas e enriquecer a sonoridade do poema. Os versos devem ser organizados em estrofes, com um espaçamento claro (uma linha vazia) entre elas para facilitar a leitura.
3. Formatação de Texto Narrativo: O texto deve ser organizado em parágrafos. As falas das personagens devem ser apresentadas em itálico e precedidas por um travessão (—), sempre em uma nova linha.

O texto DEVE iniciar OBRIGATORIAMENTE com um Título cativante em negrito (formatado em Markdown com # **Título**), seguido diretamente pelo conteúdo do texto, sem explicações adicionais, pronto para ser lido em voz alta.`;

      let responseText = "";
      try {
        const response = await ai.models.generateContent({
          model: "gemini-3.1-pro-preview",
          contents: prompt,
        });
        responseText = response.text || "";
      } catch (err: any) {
        if (err.status === 429 || err.message?.includes('429') || err.message?.includes('RESOURCE_EXHAUSTED')) {
          console.warn("Quota exceeded for gemini-3.1-pro-preview, falling back to gemini-2.5-pro...");
          const fallbackResponse = await ai.models.generateContent({
            model: "gemini-2.5-pro",
            contents: prompt,
          });
          responseText = fallbackResponse.text || "";
        } else {
          throw err;
        }
      }

      if (responseText) {
        setGeneratedText(responseText);
      } else {
        throw new Error("Empty response");
      }
    } catch (error: any) {
      console.error("Erro ao gerar texto:", error);
      if (error.status === 429 || error.message?.includes('429') || error.message?.includes('RESOURCE_EXHAUSTED')) {
        setGeneratedText("O limite de geração diário foi atingido. Por favor, tente novamente mais tarde.");
      } else {
        setGeneratedText("Desculpe, ocorreu um erro ao gerar o texto. Por favor, tente novamente.");
      }
    } finally {
      setIsGenerating(false);
    }
  };

  useEffect(() => {
    if (generatedText && !isGenerating && previewRef.current && currentView === 'create') {
      previewRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [generatedText, isGenerating, currentView]);

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSave = async () => {
    if (!generatedText) return;
    if (!user) {
      await handleLogin();
      return;
    }
    const newId = Date.now().toString();
    try {
      await setDoc(doc(db, 'users', user.uid, 'savedTexts', newId), {
        content: generatedText,
        category: textCategory,
        type: textType,
        date: new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }),
        createdAt: serverTimestamp(),
        userId: user.uid
      });
      setSaved(true);
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, `users/${user.uid}/savedTexts/${newId}`);
    }
  };

  const handleGenerateSynopsis = async () => {
    if (!generatedText) return;
    setIsGeneratingSynopsis(true);
    setSynopsis('');

    try {
      const prompt = `Faça um resumo conciso (máximo de 3 frases) do seguinte texto literário: \n\n${generatedText}`;

      let responseText = "";
      try {
        const response = await ai.models.generateContent({
          model: "gemini-3.1-pro-preview",
          contents: prompt,
        });
        responseText = response.text || "";
      } catch (err: any) {
        if (err.status === 429 || err.message?.includes('429') || err.message?.includes('RESOURCE_EXHAUSTED')) {
          console.warn("Quota exceeded for gemini-3.1-pro-preview, falling back to gemini-2.5-pro...");
          const fallbackResponse = await ai.models.generateContent({
            model: "gemini-2.5-pro",
            contents: prompt,
          });
          responseText = fallbackResponse.text || "";
        } else {
          throw err;
        }
      }

      if (responseText) {
        setSynopsis(responseText);
      }
    } catch (error: any) {
      console.error("Erro ao gerar sinopse:", error);
      if (error.status === 429 || error.message?.includes('429') || error.message?.includes('RESOURCE_EXHAUSTED')) {
        setSynopsis("O limite de geração diário foi atingido. Por favor, tente novamente mais tarde.");
      } else {
        setSynopsis("Desculpe, ocorreu um erro ao gerar a sinopse.");
      }
    } finally {
      setIsGeneratingSynopsis(false);
    }
  };

  return (
    <div className={`bg-dotted flex flex-col items-center ${currentView === 'home' ? 'h-[100dvh] overflow-hidden' : 'min-h-[100dvh]'}`}>
      
      {/* Top App Bar */}
      <header className="w-full max-w-5xl flex items-center justify-between px-6 py-4 bg-brand-light/95 sticky top-0 z-20 backdrop-blur-md border-b border-brand-border">
        <div className="flex items-center gap-4">
          <h1 className="text-xl md:text-2xl font-serif font-semibold tracking-wide flex items-center gap-2 text-brand-ink">
            <Leaf className="w-5 h-5 text-brand-gold" />
            Eco Literário
          </h1>
        </div>
        
        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-8">
          <button 
            onClick={() => setCurrentView('home')}
            className={`text-sm font-medium tracking-wide transition-colors ${currentView === 'home' ? 'text-brand-ink' : 'text-brand-muted hover:text-brand-ink'}`}
          >
            Início
          </button>
          <button 
            onClick={() => setCurrentView('create')}
            className={`text-sm font-medium tracking-wide transition-colors ${currentView === 'create' ? 'text-brand-ink' : 'text-brand-muted hover:text-brand-ink'}`}
          >
            Criar
          </button>
          <button 
            onClick={() => setCurrentView('library')}
            className={`text-sm font-medium tracking-wide transition-colors ${currentView === 'library' ? 'text-brand-ink' : 'text-brand-muted hover:text-brand-ink'}`}
          >
            Biblioteca
          </button>
        </nav>

        <button onClick={handleLogin} className="w-9 h-9 rounded-full bg-brand-border overflow-hidden border border-brand-border flex items-center justify-center hover:opacity-80 transition-all cursor-pointer" title={user ? 'Minha Conta' : 'Iniciar sessão com Google'}>
          {user && user.photoURL ? (
            <img src={user.photoURL} alt="User Avatar" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            <User className="w-5 h-5 text-brand-muted" />
          )}
        </button>
      </header>

      {/* Main Container */}
      <main className={`w-full max-w-5xl flex-1 flex flex-col relative px-4 md:px-6 pb-24 md:pb-12`}>
        
        {currentView === 'home' && (
          <div className="flex-1 flex flex-col items-center justify-center pt-2 pb-6 md:py-0 animate-in fade-in slide-in-from-bottom-4 duration-700">
            <div className="w-16 h-16 md:w-20 md:h-20 bg-brand-green text-brand-gold rounded-full flex items-center justify-center mb-6 md:mb-8 shadow-lg">
              <BookOpen className="w-8 h-8 md:w-10 md:h-10" />
            </div>
            <h2 className="text-3xl md:text-5xl lg:text-6xl font-serif font-medium text-brand-ink mb-4 md:mb-6 text-center tracking-tight leading-tight">
              O despertar literário <br className="hidden md:block"/>em sala de aula
            </h2>
            <p className="text-base md:text-xl text-brand-muted font-serif italic max-w-2xl text-center mb-8 md:mb-12 leading-relaxed px-2">
              Transforme os primeiros minutos da sua aula em uma jornada mágica. Gere contos, poemas e fábulas instantaneamente e cativa seus alunos desde o primeiro instante.
            </p>
            
            <div className="flex flex-col md:flex-row gap-4 w-full md:w-auto">
              <button 
                onClick={() => setCurrentView('create')}
                className="flex items-center justify-center gap-3 bg-brand-green text-white px-6 py-4 md:px-8 md:py-4 rounded-md font-medium tracking-wide shadow-md hover:bg-brand-ink transition-all group shrink-0"
              >
                <Sparkles className="w-5 h-5 text-brand-gold group-hover:animate-pulse" />
                Começar a Criar
                <ArrowRight className="w-4 h-4 ml-2 group-hover:translate-x-1 transition-transform" />
              </button>
            </div>
          </div>
        )}

        {currentView === 'library' && (
          <div className="pt-8 md:pt-12 animate-in fade-in slide-in-from-bottom-4 duration-500 max-w-4xl mx-auto w-full">
            <div className="flex items-center justify-between mb-10 border-b border-brand-border pb-6">
              <div>
                <h2 className="text-3xl font-serif text-brand-ink mb-2">Sua Biblioteca</h2>
                <p className="font-serif italic text-brand-muted">Um santuário para suas sementes literárias.</p>
              </div>
              <BookMarked className="w-10 h-10 text-brand-gold opacity-50" />
            </div>

            {selectedText ? (
              <div className="bg-white border border-brand-border rounded-md p-6 md:p-12 shadow-sm relative animate-in fade-in zoom-in-95 duration-300">
                 <button 
                  onClick={() => setSelectedText(null)}
                  className="text-sm text-brand-muted hover:text-brand-ink mb-8 flex items-center gap-2 font-medium"
                 >
                   &larr; Voltar para a biblioteca
                 </button>
                 
                 <div className="flex flex-wrap items-center gap-4 mb-8 text-xs font-semibold uppercase tracking-wider text-brand-muted">
                    <span className="bg-brand-light px-3 py-1 rounded-sm border border-brand-border text-brand-ink">{selectedText.category}</span>
                    <span className="bg-brand-light px-3 py-1 rounded-sm border border-brand-border text-brand-ink">{selectedText.type}</span>
                    <span className="flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" />{selectedText.date}</span>
                 </div>

                 <div className="prose-h1:text-3xl prose-h1:font-serif prose-h1:font-medium prose-h1:text-brand-ink prose-h1:mb-8 prose-h1:text-center prose-h2:text-2xl prose-h2:font-serif prose-h2:font-medium prose-h2:text-brand-ink prose-h2:mb-6 prose-h3:text-xl prose-h3:font-serif prose-h3:font-medium prose-h3:text-brand-ink prose-h3:mb-4 prose-p:font-serif prose-p:text-[1.2rem] prose-p:leading-[1.8] prose-p:mb-[1.5cm] prose-p:text-brand-ink prose-p:whitespace-pre-wrap text-justify overflow-hidden">
                  <Markdown>{selectedText.content}</Markdown>
                 </div>

                 <div className="mt-12 flex justify-end">
                    <button
                      onClick={() => handleCopy(selectedText.content)}
                      className="flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-brand-ink bg-brand-light border border-brand-border hover:bg-white transition-colors rounded-sm shadow-sm"
                    >
                      {copied ? <CheckCircle className="w-4 h-4 text-brand-green" /> : <Copy className="w-4 h-4" />}
                      {copied ? 'Copiado!' : 'Copiar Texto'}
                    </button>
                 </div>
              </div>
            ) : !user ? (
              <div className="flex flex-col items-center justify-center py-20 text-center bg-white/50 rounded-lg border border-brand-border/50 border-dashed">
                <User className="w-16 h-16 text-brand-border mb-4" />
                <p className="text-lg font-serif text-brand-ink mb-2">Faça login para ver seus textos salvos.</p>
                <button 
                  onClick={handleLogin}
                  className="bg-brand-ink text-white px-6 py-2 rounded-md font-medium text-sm hover:bg-brand-green transition-colors mt-4"
                >
                  Iniciar Sessão
                </button>
              </div>
            ) : savedTexts.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center bg-white/50 rounded-lg border border-brand-border/50 border-dashed">
                <Library className="w-16 h-16 text-brand-border mb-4" />
                <p className="text-lg font-serif text-brand-ink mb-2">Sua biblioteca está vazia.</p>
                <p className="text-brand-muted mb-8">Gere e salve novos textos para que eles apareçam aqui.</p>
                <button 
                  onClick={() => setCurrentView('create')}
                  className="bg-brand-green text-white px-6 py-2.5 rounded-md text-sm font-medium tracking-wide shadow-sm hover:bg-brand-ink transition-colors"
                >
                  Criar Primeiro Texto
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {savedTexts.map(item => (
                  <button 
                    key={item.id}
                    onClick={() => setSelectedText(item)}
                    className="flex flex-col text-left bg-white border border-brand-border rounded-md p-6 hover:shadow-md hover:border-brand-gold/50 transition-all group"
                  >
                    <div className="flex w-full items-center justify-between mb-4">
                      <div className="flex gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider bg-brand-light text-brand-muted px-2 py-1 rounded-sm border border-brand-border">{item.category}</span>
                        <span className="text-[10px] font-bold uppercase tracking-wider bg-brand-light text-brand-muted px-2 py-1 rounded-sm border border-brand-border">{item.type}</span>
                      </div>
                      <span className="text-[11px] text-brand-muted font-medium">{item.date}</span>
                    </div>
                    <p className="font-serif text-brand-ink text-base line-clamp-3 leading-relaxed mb-4 flex-1">
                      {item.content}
                    </p>
                    <div className="w-full flex items-center justify-between text-brand-gold text-sm font-medium mt-2">
                       <span className="group-hover:underline">Ler completo</span>
                       <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {currentView === 'create' && (
          <div className="w-full flex flex-col md:flex-row pt-6 md:pt-4 max-w-5xl mx-auto animate-in fade-in duration-500">
            {/* Left Side: Form */}
            <div className="w-full md:w-[460px] md:pr-8 flex-shrink-0 flex flex-col">
              
              <div className="text-left mb-8 w-full">
                <h2 className="text-4xl font-serif mb-3 tracking-tight text-brand-ink">Ateliê de Criação</h2>
                <p className="font-serif italic text-brand-muted text-[17px] leading-relaxed">
                  Cultive sua narrativa. Defina as raízes e o tom para a próxima semente literária.
                </p>
              </div>

              <div className="space-y-10 w-full">
                
                {/* GÊNERO LITERÁRIO */}
                <section>
                  <h3 className="text-[11px] font-semibold tracking-[0.1em] text-brand-muted uppercase mb-4">Gênero Literário e Tipo</h3>
                  <div className="grid grid-cols-2 gap-4 mb-4">
                    <button 
                      onClick={() => { setTextCategory('Narrativo'); setTextType(TEXT_SUBTYPES['Narrativo'][0]); }}
                      className={`flex flex-col items-center justify-center p-5 rounded-md border transition-all ${
                        textCategory === 'Narrativo' 
                        ? 'border-brand-ink shadow-sm bg-white' 
                        : 'border-brand-border bg-brand-border/20 text-brand-muted hover:border-brand-muted'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-base font-medium">Narrativo</span>
                        <BookOpen className="w-5 h-5" />
                      </div>
                    </button>
                    <button 
                      onClick={() => { setTextCategory('Poético'); setTextType(TEXT_SUBTYPES['Poético'][0]); }}
                      className={`flex flex-col items-center justify-center p-5 rounded-md border transition-all ${
                        textCategory === 'Poético' 
                        ? 'border-brand-ink shadow-sm bg-white' 
                        : 'border-brand-border bg-brand-border/20 text-brand-muted hover:border-brand-muted'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-base font-medium">Poético</span>
                        <PenTool className="w-4 h-4" />
                      </div>
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {TEXT_SUBTYPES[textCategory].map(type => (
                      <button 
                        key={type}
                        onClick={() => setTextType(type)}
                        className={`px-4 py-1.5 rounded-full text-[13px] border transition-all ${
                          textType === type 
                          ? 'bg-brand-muted text-white border-brand-muted shadow-sm' 
                          : 'bg-white/80 border-brand-border text-brand-muted hover:border-brand-muted/70'
                        }`}
                      >
                        {type}
                      </button>
                    ))}
                  </div>
                </section>

                {/* ESTILO LITERÁRIO */}
                <section>
                  <h3 className="text-[11px] font-semibold tracking-[0.1em] text-brand-muted uppercase mb-4">Estilo Literário</h3>
                  <div className="flex flex-wrap gap-2">
                    {STYLES.map(s => (
                      <button 
                        key={s}
                        onClick={() => setStyle(s)}
                        className={`px-5 py-2 rounded-full text-[13px] border transition-all ${
                          style === s 
                          ? 'bg-brand-green text-white border-brand-green shadow-md tracking-wide' 
                          : 'bg-white/80 border-brand-border text-brand-ink hover:border-brand-green/30'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </section>

                {/* TOM DA OBRA */}
                <section>
                  <h3 className="text-[11px] font-semibold tracking-[0.1em] text-brand-muted uppercase mb-4">Tom da Obra</h3>
                  <div className="grid grid-cols-2 gap-4">
                    
                    {TONES.map((t, index) => {
                      if (index === 0) {
                        return (
                          <button 
                            key={t.id}
                            onClick={() => setTone(t.id)}
                            className="row-span-2 col-span-1 relative rounded-md overflow-hidden border border-brand-border group h-48 md:h-56"
                          >
                            <img src={t.image} alt={t.label} className="absolute inset-0 w-full h-full object-cover transition-transform group-hover:scale-105" />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"></div>
                            {tone === t.id && (
                              <div className="absolute top-3 right-3 w-6 h-6 rounded-full bg-brand-gold flex items-center justify-center text-white shadow-sm">
                                <Check className="w-4 h-4" />
                              </div>
                            )}
                            <div className="absolute bottom-4 left-4 text-left">
                              <h4 className="text-white text-lg font-medium tracking-wide mb-0.5">{t.label}</h4>
                              <p className="text-white/80 text-xs font-serif italic">{t.sub}</p>
                            </div>
                          </button>
                        );
                      }
                      
                      return (
                        <button 
                          key={t.id}
                          onClick={() => setTone(t.id)}
                          className="col-span-1 relative rounded-md overflow-hidden border border-brand-border group min-h-[90px] md:min-h-[104px]"
                        >
                          <img src={t.image} alt={t.label} className="absolute inset-0 w-full h-full object-cover transition-transform group-hover:scale-105" />
                          <div className="absolute inset-0 bg-black/50 transition-colors group-hover:bg-black/40"></div>
                          {tone === t.id && (
                            <div className="absolute top-2 right-2 w-5 h-5 rounded-full bg-brand-gold flex items-center justify-center text-white z-10 shadow-sm">
                              <Check className="w-3 h-3" />
                            </div>
                          )}
                          <div className="absolute bottom-3 left-3 text-left z-10">
                            <h4 className="text-white text-sm md:text-[15px] font-medium tracking-wide leading-tight">{t.label}</h4>
                          </div>
                        </button>
                      );
                    })}

                  </div>
                </section>

                {/* FAIXA ETÁRIA */}
                <section>
                  <h3 className="text-[11px] font-semibold tracking-[0.1em] text-brand-muted uppercase mb-5">Faixa Etária</h3>
                  <div className="px-1 relative">
                    <input 
                      type="range" 
                      min="0" max="3" 
                      step="1"
                      value={ageValue} 
                      onChange={(e) => setAgeValue(e.target.value)} 
                    />
                    <div className="flex justify-between mt-3 text-[10px] font-semibold text-brand-ink uppercase tracking-wider">
                      {AGE_GROUPS.map((label, idx) => (
                        <span key={label} className={`flex-1 ${idx===0 ? 'text-left' : idx===3 ? 'text-right' : 'text-center'} ${parseInt(ageValue) === idx ? "text-brand-green font-bold text-[11px]" : "text-brand-muted"}`}>
                          {label}
                        </span>
                      ))}
                    </div>
                  </div>
                </section>

                {/* COMPRIMENTO DO TEXTO */}
                <section>
                  <h3 className="text-[11px] font-semibold tracking-[0.1em] text-brand-muted uppercase mb-4">Comprimento do Texto</h3>
                  <div className="flex bg-brand-border/30 p-1 rounded-md border border-brand-border/50">
                    {LENGTHS.map(l => (
                      <button 
                        key={l.id}
                        onClick={() => setLengthId(l.id)}
                        className={`flex-1 py-2.5 text-[14px] font-medium rounded-sm transition-all ${
                          lengthId === l.id 
                          ? 'bg-white shadow-sm text-brand-ink' 
                          : 'text-brand-muted hover:text-brand-ink relative z-0'
                        }`}
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-center text-xs font-serif italic text-brand-muted mt-4">
                    {LENGTHS.find(l => l.id === lengthId)?.desc}
                  </p>
                </section>

                {/* MAIS INSTRUÇÕES */}
                <section>
                  <h3 className="text-[11px] font-semibold tracking-[0.1em] text-brand-muted uppercase mb-4">Mais Instruções (Opcional)</h3>
                  <div className="relative">
                    <textarea 
                      value={customInstructions}
                      onChange={(e) => setCustomInstructions(e.target.value)}
                      placeholder="Ex: Adicionar elementos de folclore brasileiro ou ter foco em lições sobre amizade..."
                      className="w-full bg-white border border-brand-border rounded-md p-4 text-[14.5px] focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold/30 placeholder:text-brand-muted/70 min-h-[90px] resize-y italic font-serif leading-relaxed"
                    />
                    <PenTool className="absolute bottom-4 right-4 w-4 h-4 text-brand-border" />
                  </div>
                </section>

                {/* GERAR BUTTON */}
                <section className="pt-2 md:pt-4">
                  <button
                    onClick={generateLitararyText}
                    disabled={isGenerating}
                    className="w-full flex items-center justify-center gap-3 bg-brand-green text-white rounded-md py-5 px-6 text-[15px] font-medium tracking-[0.05em] uppercase hover:bg-brand-ink transition-colors disabled:opacity-80 shadow-md"
                  >
                    {isGenerating ? (
                      <>
                        <RefreshCw className="w-5 h-5 animate-spin" />
                        Gerando Manuscrito...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-5 h-5 text-brand-light" fill="currentColor" />
                        Gerar Manuscrito
                      </>
                    )}
                  </button>
                  <p className="text-center text-xs font-serif text-brand-ink mt-4 flex items-center justify-center gap-1.5 opacity-80 mb-4">
                    Início da aula em instantes <Leaf className="w-3 h-3 text-brand-gold ml-1" />
                  </p>
                </section>
              </div>
            </div>

            {/* Right Side / Bottom: Preview */}
            <div ref={previewRef} className="w-full md:flex-1 md:pl-10 mt-12 md:mt-0 flex flex-col md:h-full md:max-h-[calc(100vh-120px)] md:sticky md:top-24">
              {generatedText ? (
                <div className="bg-white border border-brand-border rounded-md p-8 md:p-12 shadow-[0_8px_32px_rgba(0,0,0,0.04)] relative group w-full mb-10 mt-4 md:mt-6 overflow-y-auto max-h-full">
                  <div className="absolute top-0 left-0 bg-brand-light text-brand-muted px-4 py-2 text-[10px] sm:text-xs uppercase tracking-widest font-semibold border-b border-r border-brand-border rounded-br-lg rounded-tl-md flex items-center gap-2 z-10">
                    Manuscrito Gerado
                  </div>
                  <div className="absolute top-4 right-4 flex gap-2">
                    <button
                      onClick={generateLitararyText}
                      disabled={isGenerating}
                      className="p-2 text-brand-muted bg-brand-light border border-brand-border hover:bg-white hover:text-brand-ink transition-colors rounded-sm opacity-100 md:opacity-0 md:group-hover:opacity-100 flex items-center gap-2 text-xs font-medium uppercase tracking-wider disabled:opacity-50"
                      title="Gerar nova versão"
                    >
                      <RefreshCw className={`w-4 h-4 ${isGenerating ? 'animate-spin' : ''}`} />
                      <span className="hidden md:inline">Regenerar</span>
                    </button>
                    <button
                      onClick={handleSave}
                      disabled={saved}
                      className="p-2 text-brand-muted bg-brand-light border border-brand-border hover:bg-white hover:text-brand-ink transition-colors rounded-sm opacity-100 md:opacity-0 md:group-hover:opacity-100 flex items-center gap-2 text-xs font-medium uppercase tracking-wider disabled:opacity-50"
                      title="Salvar na Biblioteca"
                    >
                      {saved ? <Bookmark className="w-4 h-4 text-brand-gold fill-brand-gold" /> : <Bookmark className="w-4 h-4" />}
                      <span className="hidden md:inline">{saved ? 'Salvo' : 'Salvar'}</span>
                    </button>
                    <button
                      onClick={() => handleCopy(generatedText)}
                      className="p-2 text-brand-muted bg-brand-light border border-brand-border hover:bg-white hover:text-brand-ink transition-colors rounded-sm opacity-100 md:opacity-0 md:group-hover:opacity-100 flex items-center gap-2 text-xs font-medium uppercase tracking-wider"
                      title="Copiar texto gerado"
                    >
                      {copied ? <CheckCircle className="w-4 h-4 text-brand-green" /> : <Copy className="w-4 h-4" />}
                      <span className="hidden md:inline">{copied ? 'Copiado!' : 'Copiar'}</span>
                    </button>
                  </div>
                  <div className="prose-h1:text-3xl prose-h1:font-serif prose-h1:font-medium prose-h1:text-brand-ink prose-h1:mb-8 prose-h1:text-center prose-h2:text-2xl prose-h2:font-serif prose-h2:font-medium prose-h2:text-brand-ink prose-h2:mb-6 prose-h3:text-xl prose-h3:font-serif prose-h3:font-medium prose-h3:text-brand-ink prose-h3:mb-4 prose-p:font-serif prose-p:text-[1.2rem] prose-p:leading-[1.8] prose-p:mb-[1.5cm] prose-p:text-brand-ink prose-p:whitespace-pre-wrap text-justify mt-8">
                    <Markdown>{generatedText}</Markdown>
                  </div>
                  
                  <div className="mt-12 pt-8 border-t border-brand-border/60 text-center">
                    {!synopsis && !isGeneratingSynopsis ? (
                      <button
                        onClick={handleGenerateSynopsis}
                        className="inline-flex items-center gap-2 px-6 py-3 bg-brand-light border border-brand-border text-brand-ink rounded-md hover:border-brand-gold hover:text-brand-gold transition-colors text-xs font-semibold uppercase tracking-widest shadow-sm"
                      >
                        <Sparkles className="w-4 h-4" />
                        Gerar Sinopse Curta
                      </button>
                    ) : isGeneratingSynopsis ? (
                      <div className="inline-flex items-center gap-3 text-brand-muted text-xs font-semibold uppercase tracking-widest">
                        <div className="w-4 h-4 border-2 border-brand-gold border-t-transparent rounded-full animate-spin"></div>
                        Tecendo sinopse...
                      </div>
                    ) : (
                      <div className="bg-brand-light p-6 md:p-8 rounded-md border border-brand-border relative text-left">
                        <h4 className="text-xs font-semibold uppercase tracking-widest text-brand-muted mb-4 flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-brand-gold" />
                          Sinopse Curta
                        </h4>
                        <p className="font-serif text-brand-ink leading-[1.8] text-[1.1rem]">
                          {synopsis}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex-col items-center justify-center h-full text-brand-muted text-center max-w-sm mx-auto opacity-60 hidden md:flex min-h-[400px]">
                  <PenTool className="w-12 h-12 mb-4 text-brand-border" />
                  <p className="font-serif text-lg italic tracking-wide">O pergaminho aguarda suas instruções...</p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 w-full bg-white border-t border-brand-border flex items-center justify-around py-3 px-2 z-20 pb-safe shadow-[0_-4px_20px_rgba(0,0,0,0.03)] pb-6">
        <button 
          onClick={() => setCurrentView('home')}
          className={`flex flex-col items-center gap-1.5 w-20 relative transition-colors ${currentView === 'home' ? 'text-brand-ink' : 'text-brand-muted hover:text-brand-ink'}`}
        >
          <Home className="w-[22px] h-[22px]" />
          <span className={`text-[10px] tracking-wide ${currentView === 'home' ? 'font-bold' : 'font-medium'}`}>Início</span>
          {currentView === 'home' && <div className="w-1 h-1 rounded-full bg-brand-gold mt-1 absolute -bottom-2"></div>}
        </button>
        <button 
          onClick={() => setCurrentView('create')}
          className={`flex flex-col items-center gap-1.5 w-20 relative transition-colors ${currentView === 'create' ? 'text-brand-ink' : 'text-brand-muted hover:text-brand-ink'}`}
        >
          <BookOpen className="w-[26px] h-[26px]" />
          <span className={`text-[10px] tracking-wide ${currentView === 'create' ? 'font-bold' : 'font-medium'}`}>Criar</span>
          {currentView === 'create' && <div className="w-1 h-1 rounded-full bg-brand-gold mt-1 absolute -bottom-2"></div>}
        </button>
        <button 
          onClick={() => setCurrentView('library')}
          className={`flex flex-col items-center gap-1.5 w-20 relative transition-colors ${currentView === 'library' ? 'text-brand-ink' : 'text-brand-muted hover:text-brand-ink'}`}
        >
          <Library className="w-[22px] h-[22px]" />
          <span className={`text-[10px] tracking-wide ${currentView === 'library' ? 'font-bold' : 'font-medium'}`}>Biblioteca</span>
          {currentView === 'library' && <div className="w-1 h-1 rounded-full bg-brand-gold mt-1 absolute -bottom-2"></div>}
        </button>
      </nav>

      {isAuthModalOpen && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4 transition-opacity" onClick={() => setIsAuthModalOpen(false)}>
          <div className="bg-white rounded-lg shadow-xl w-full max-w-sm overflow-hidden animate-in fade-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
            <div className="p-6">
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-xl font-serif font-medium text-brand-ink">
                  {user ? 'Sua Conta' : 'Acesso à Biblioteca'}
                </h3>
                <button onClick={() => setIsAuthModalOpen(false)} className="text-brand-muted hover:text-brand-ink transition-colors">
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 6 6 18"/><path d="m6 6 12 12"/>
                  </svg>
                </button>
              </div>
              
              {user ? (
                <div className="flex flex-col items-center">
                  {user.photoURL ? (
                    <img src={user.photoURL} alt="Avatar" className="w-20 h-20 rounded-full mb-4 border-2 border-brand-light shadow-sm" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="w-20 h-20 rounded-full bg-brand-light flex items-center justify-center mb-4 border-2 border-transparent">
                      <User className="w-10 h-10 text-brand-muted" />
                    </div>
                  )}
                  <p className="font-medium text-brand-ink text-lg">{user.displayName || 'Usuário'}</p>
                  <p className="text-sm text-brand-muted mb-6">{user.email}</p>
                  <p className="text-sm text-center text-brand-muted mb-6 px-2">
                    Sua sessão está ativa. Seus textos gerados poderão ser salvos na sua biblioteca pessoal.
                  </p>
                  
                  <button
                    onClick={async () => {
                      await signOut(auth);
                      setIsAuthModalOpen(false);
                      setSavedTexts([]);
                    }}
                    className="w-full py-2.5 bg-red-50 text-red-600 font-medium rounded hover:bg-red-100 transition-colors tracking-wide"
                  >
                    Terminar Sessão
                  </button>
                </div>
              ) : (
                <div className="flex flex-col items-center">
                  <div className="w-16 h-16 bg-brand-light text-brand-gold rounded-full flex items-center justify-center mb-4 border border-brand-border">
                    <BookMarked className="w-8 h-8" />
                  </div>
                  <p className="text-center text-brand-muted mb-6 px-2">
                    Inicie sessão com o Google para salvar seus textos literários em sua biblioteca pessoal e acessá-los de qualquer dispositivo.
                  </p>
                  <button
                    onClick={async () => {
                      try {
                        await signInWithPopup(auth, googleProvider);
                        setIsAuthModalOpen(false);
                      } catch (e) {
                        console.error('Auth error', e);
                      }
                    }}
                    className="w-full py-2.5 bg-brand-ink text-white font-medium rounded hover:opacity-90 transition-opacity flex items-center justify-center gap-3 tracking-wide"
                  >
                    <svg className="w-5 h-5 bg-white rounded-full p-[2px]" viewBox="0 0 24 24">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                    </svg>
                    Continuar com Google
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
