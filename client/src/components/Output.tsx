// client/src/components/Output.tsx
// Output tab — shows raw feed.xml and feed.html content with copy/clipboard support.

import { useState, useEffect } from 'react';
import { getFeedContent } from '../api';

type OutputFile = 'feed.xml' | 'feed.html';

export function Output() {
  const [activeFile, setActiveFile] = useState<OutputFile>('feed.xml');
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const loadContent = async (file: OutputFile) => {
    setLoading(true);
    setError('');
    setContent('');
    try {
      const text = await getFeedContent(file);
      setContent(text);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load file');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadContent(activeFile);
  }, [activeFile]);

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const feedXmlUrl = `${window.location.protocol}//${window.location.hostname}:3000/feed.xml`;

  return (
    <div className="space-y-4">
      {/* Feed URL */}
      <div className="bg-forest-50 border border-forest-200 rounded-xl p-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <div className="text-xs font-medium text-forest-700 mb-1">RSS Feed URL</div>
            <code className="text-sm text-forest-900 font-mono">{feedXmlUrl}</code>
          </div>
          <button
            onClick={() => handleCopy(feedXmlUrl)}
            className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-forest-700 border border-forest-300 rounded-lg bg-white hover:bg-forest-50 transition-colors"
          >
            {copied ? (
              <>
                <svg className="w-3.5 h-3.5 text-forest-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                Copied!
              </>
            ) : (
              <>
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                </svg>
                Copy URL
              </>
            )}
          </button>
        </div>
      </div>

      {/* File tabs */}
      <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
        {/* Tab bar */}
        <div className="flex border-b border-stone-200 bg-stone-50">
          {(['feed.xml', 'feed.html'] as OutputFile[]).map(file => (
            <button
              key={file}
              onClick={() => setActiveFile(file)}
              className={`px-5 py-3 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeFile === file
                  ? 'border-forest-600 text-forest-700 bg-white'
                  : 'border-transparent text-stone-500 hover:text-stone-700'
              }`}
            >
              {file}
            </button>
          ))}
          <div className="flex-1" />
          {content && (
            <button
              onClick={() => handleCopy(content)}
              className="px-4 py-2 my-1.5 mr-2 flex items-center gap-1.5 text-xs font-medium text-stone-600 border border-stone-300 rounded-md bg-white hover:bg-stone-50 transition-colors"
            >
              {copied ? (
                <>
                  <svg className="w-3.5 h-3.5 text-forest-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  Copied!
                </>
              ) : (
                <>
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                  </svg>
                  Copy
                </>
              )}
            </button>
          )}
        </div>

        {/* Content area */}
        <div className="relative">
          {loading && (
            <div className="absolute inset-0 flex items-center justify-center bg-white/80 z-10">
              <div className="animate-spin rounded-full h-8 w-8 border-2 border-forest-600 border-t-transparent" />
            </div>
          )}

          {error && !loading && (
            <div className="p-6 text-center text-stone-400">
              <p className="text-sm">{error}</p>
              <p className="text-xs mt-1">Run the aggregator first to generate output files.</p>
            </div>
          )}

          {!error && !loading && content && (
            <pre className="p-4 text-xs text-stone-700 font-mono leading-relaxed overflow-auto max-h-[60vh] bg-stone-950 text-green-300 whitespace-pre-wrap break-all">
              {content}
            </pre>
          )}

          {!error && !loading && !content && (
            <div className="p-6 text-center text-stone-400 text-sm">
              No content available.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
