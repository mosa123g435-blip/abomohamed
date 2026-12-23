import { Package } from 'lucide-react';
import { useState } from 'react';

interface ProductImageProps {
  src?: string;
  alt: string;
  category?: string;
  className?: string;
}

export function ProductImage({ src, alt, category, className = 'aspect-[4/3] w-full' }: ProductImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${className} bg-slate-100 flex flex-col items-center justify-center gap-1.5 text-slate-400 select-none`}
      >
        <Package className="w-6 h-6 stroke-[1.5]" />
        {category ? (
          <span className="text-[11px] font-medium text-slate-500 px-2 truncate max-w-full">
            {category}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-cover bg-slate-100`}
    />
  );
}
