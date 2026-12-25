import {useEffect, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Film,
  ImagePlus,
  Link2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {ProductImage} from './ProductImage';
import {MarketInsightPanel} from './MarketInsightPanel';
import {readAndCompressImage, readVideoFileAsDataUrl} from '../utils/imageHelpers';
import {
  getCurrencySymbol,
  getProductMediaList,
  inferMediaTypeFromUrl,
  isSafeMediaUrl,
  validateProductInput,
} from '../utils/storeLogic';
import type {Category, MediaItem, Product} from '../types';

interface ProductModalProps {
  open: boolean;
  editingProduct: Product | null;
  categories: Category[];
  currency: string;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    name: string;
    price: number;
    salePrice: number | null;
    category: string;
    available: boolean;
    stockQty: number | null;
    sku: string;
    description: string;
    image: string;
    media: MediaItem[];
    reviewMedia: MediaItem[];
  }) => void;
  onQuickAddCategory: (name: string) => Category | null;
}

function makeMediaId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function ProductModal({
  open,
  editingProduct,
  categories,
  currency,
  onClose,
  onSave,
  onQuickAddCategory,
}: ProductModalProps) {
  const galleryFileRef = useRef<HTMLInputElement>(null);
  const reviewFileRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [category, setCategory] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [stockQty, setStockQty] = useState('');
  const [sku, setSku] = useState('');
  const [description, setDescription] = useState('');
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [galleryUrlInput, setGalleryUrlInput] = useState('');
  const [reviewMedia, setReviewMedia] = useState<MediaItem[]>([]);
  const [reviewUrlInput, setReviewUrlInput] = useState('');
  const [reviewCaptionInput, setReviewCaptionInput] = useState('');
  const [available, setAvailable] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const [uploadingReview, setUploadingReview] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingProduct) {
      setName(editingProduct.name);
      setPrice(String(editingProduct.price));
      setSalePrice(editingProduct.salePrice !== null ? String(editingProduct.salePrice) : '');
      setCategory(editingProduct.category);
      setStockQty(editingProduct.stockQty !== null ? String(editingProduct.stockQty) : '');
      setSku(editingProduct.sku || '');
      setDescription(editingProduct.description || '');
      setMedia(getProductMediaList(editingProduct));
      setReviewMedia(
        Array.isArray(editingProduct.reviewMedia) ? editingProduct.reviewMedia : []
      );
      setAvailable(editingProduct.available);
    } else {
      setName('');
      setPrice('');
      setSalePrice('');
      setCategory(categories[0]?.name || '');
      setStockQty('');
      setSku('');
      setDescription('');
      setMedia([]);
      setReviewMedia([]);
      setAvailable(true);
    }
    setGalleryUrlInput('');
    setReviewUrlInput('');
    setReviewCaptionInput('');
    setNewCategoryName('');
    setShowNewCategory(false);
    setError(null);
  }, [open, editingProduct, categories]);

  if (!open) return null;

  const currencySymbol = getCurrencySymbol(currency);

  const processFiles = async (files: FileList, target: 'gallery' | 'review') => {
    if (target === 'gallery') setUploadingGallery(true);
    else setUploadingReview(true);
    setError(null);
    const added: MediaItem[] = [];
    const failures: string[] = [];

    try {
      for (const file of Array.from(files)) {
        try {
          if (file.type.startsWith('video/')) {
            const dataUrl = await readVideoFileAsDataUrl(file);
            added.push({
              id: makeMediaId(target === 'gallery' ? 'med' : 'rev'),
              type: 'video',
              url: dataUrl,
            });
          } else if (file.type.startsWith('image/')) {
            const dataUrl = await readAndCompressImage(file, 960, 0.82);
            added.push({
              id: makeMediaId(target === 'gallery' ? 'med' : 'rev'),
              type: 'image',
              url: dataUrl,
            });
          } else {
            failures.push(`${file.name}: unsupported file type`);
          }
        } catch (err: unknown) {
          failures.push(
            `${file.name}: ${err instanceof Error ? err.message : 'upload failed'}`
          );
        }
      }

      if (added.length > 0) {
        if (target === 'gallery') setMedia((prev) => [...prev, ...added]);
        else setReviewMedia((prev) => [...prev, ...added]);
      }
      if (failures.length > 0) {
        setError(failures[0]);
      }
    } finally {
      if (target === 'gallery') setUploadingGallery(false);
      else setUploadingReview(false);
    }
  };

  const handleGalleryFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      await processFiles(e.target.files, 'gallery');
    }
    e.target.value = '';
  };

  const handleReviewFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      await processFiles(e.target.files, 'review');
    }
    e.target.value = '';
  };

  const handleAddGalleryUrl = () => {
    const trimmed = galleryUrlInput.trim();
    if (!trimmed) return;
    if (!isSafeMediaUrl(trimmed)) {
      setError('Enter a valid https:// or http:// image or video URL.');
      return;
    }
    setError(null);
    setMedia((prev) => [
      ...prev,
      {
        id: makeMediaId('med'),
        type: inferMediaTypeFromUrl(trimmed),
        url: trimmed,
      },
    ]);
    setGalleryUrlInput('');
  };

  const handleAddReviewUrl = () => {
    const trimmed = reviewUrlInput.trim();
    if (!trimmed) return;
    if (!isSafeMediaUrl(trimmed)) {
      setError('Enter a valid https:// or http:// review image or video URL.');
      return;
    }
    setError(null);
    setReviewMedia((prev) => [
      ...prev,
      {
        id: makeMediaId('rev'),
        type: inferMediaTypeFromUrl(trimmed),
        url: trimmed,
        caption: reviewCaptionInput.trim() || undefined,
      },
    ]);
    setReviewUrlInput('');
    setReviewCaptionInput('');
  };

  const moveItem = (
    list: MediaItem[],
    index: number,
    direction: -1 | 1,
    setter: (next: MediaItem[]) => void
  ) => {
    const target = index + direction;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setter(next);
  };

  const handleAddInlineCategory = () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    const created = onQuickAddCategory(trimmed);
    if (created) {
      setCategory(created.name);
      setNewCategoryName('');
      setShowNewCategory(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const validationError = validateProductInput({name, price, salePrice});
    if (validationError) {
      setError(validationError);
      return;
    }

    const parsedStock =
      stockQty.trim() !== '' && !Number.isNaN(Number(stockQty))
        ? Math.max(0, Math.floor(Number(stockQty)))
        : null;

    const firstImage = media.find((m) => m.type === 'image');
    const coverImage = firstImage?.url || media[0]?.url || '';

    onSave({
      id: editingProduct?.id,
      name: name.trim(),
      price: Number(price),
      salePrice: salePrice.trim() ? Number(salePrice) : null,
      category: category.trim() || 'General',
      available,
      stockQty: parsedStock,
      sku: sku.trim(),
      description: description.trim(),
      image: coverImage,
      media,
      reviewMedia,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-modal-title"
        className="w-full sm:max-w-xl max-h-[92vh] bg-white dark:bg-[#18181b] border border-transparent dark:border-white/[0.1] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-sheet-up sm:animate-fade-scale"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-black/15 dark:bg-white/20 rounded-full mx-auto mt-3 sm:hidden shrink-0" />
        <div className="px-6 py-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between shrink-0">
          <h2 id="product-modal-title" className="text-lg font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
            {editingProduct ? 'Edit product' : 'Add product'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product modal"
            className="p-2 rounded-full hover:bg-[#f5f5f7] dark:hover:bg-[#27272a] text-[#6e6e73] dark:text-[#a1a1aa] min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-5 flex-1 pb-safe">
          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-[#ff3b30]/10 dark:bg-[#ff3b30]/20 text-[#d70015] dark:text-[#ff6961] text-xs flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Product Photos & Videos Gallery */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8]">
                Product photos &amp; videos ({media.length})
              </span>
              <span className="text-[11px] text-[#86868b] dark:text-[#a1a1aa]">
                First photo is cover
              </span>
            </div>

            {media.length > 0 && (
              <div className="flex gap-2.5 overflow-x-auto pb-2 snap-x">
                {media.map((item, idx) => (
                  <div
                    key={item.id}
                    className="relative w-24 h-24 rounded-2xl overflow-hidden bg-[#f5f5f7] dark:bg-[#27272a] border border-black/[0.08] dark:border-white/[0.1] shrink-0 snap-start group"
                  >
                    {item.type === 'video' ? (
                      <video
                        src={item.url}
                        muted
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ProductImage
                        src={item.url}
                        alt={`Product media ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                    )}
                    {item.type === 'video' && (
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/65 text-white text-[9px] font-semibold inline-flex items-center gap-0.5">
                        <Film className="w-2.5 h-2.5" />
                        Video
                      </span>
                    )}
                    {idx === 0 && (
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded-md bg-[#0071e3] text-white text-[9px] font-semibold">
                        Cover
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setMedia((prev) => prev.filter((m) => m.id !== item.id))}
                      aria-label={`Remove media ${idx + 1}`}
                      className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/65 hover:bg-[#ff3b30] text-white flex items-center justify-center transition-colors"
                    >
                      <X className="w-3 h-3" />
                    </button>
                    {media.length > 1 && (
                      <div className="absolute bottom-1 right-1 flex items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveItem(media, idx, -1, setMedia)}
                          aria-label={`Move media ${idx + 1} left`}
                          className="w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center disabled:opacity-30"
                        >
                          <ChevronLeft className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === media.length - 1}
                          onClick={() => moveItem(media, idx, 1, setMedia)}
                          aria-label={`Move media ${idx + 1} right`}
                          className="w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center disabled:opacity-30"
                        >
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={galleryFileRef}
                type="file"
                multiple
                accept="image/*,video/mp4,video/webm,video/ogg,video/quicktime"
                onChange={(e) => void handleGalleryFileChange(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingGallery}
                onClick={() => galleryFileRef.current?.click()}
                className="min-h-[40px] px-4 py-2 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] dark:bg-[#27272a] dark:hover:bg-[#3f3f46] text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7] inline-flex items-center gap-1.5 transition-colors"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                {uploadingGallery ? 'Adding…' : 'Upload photos / videos'}
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="url"
                value={galleryUrlInput}
                onChange={(e) => setGalleryUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddGalleryUrl();
                  }
                }}
                placeholder="Paste image or video URL (MP4/WebM/JPG/PNG)"
                aria-label="Product media URL"
                className="flex-1 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] text-xs outline-none focus:ring-2 focus:ring-[#0071e3]/30"
              />
              <button
                type="button"
                onClick={handleAddGalleryUrl}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#1d1d1f] dark:bg-[#f5f5f7] text-white dark:text-[#09090b] text-xs font-medium inline-flex items-center gap-1 shrink-0"
              >
                <Link2 className="w-3.5 h-3.5" />
                Add URL
              </button>
            </div>
            <p className="text-[11px] text-[#86868b] dark:text-[#a1a1aa]">
              Add as many product photos or videos as you want. Local videos up to 5 MB; paste hosted URLs for larger files.
            </p>
          </div>

          {/* Product Name */}
          <div>
            <label
              htmlFor="prod-name"
              className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
            >
              Product name
            </label>
            <input
              id="prod-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Handmade Cotton Tote"
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] text-sm outline-none focus:ring-2 focus:ring-[#0071e3]/30"
            />
          </div>

          {/* Price Row */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="prod-price"
                className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
              >
                Price ({currencySymbol.trim()})
              </label>
              <input
                id="prod-price"
                required
                type="number"
                min="0"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] text-sm tabular-nums outline-none focus:ring-2 focus:ring-[#0071e3]/30"
              />
            </div>
            <div>
              <label
                htmlFor="prod-sale"
                className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
              >
                Sale price (optional)
              </label>
              <input
                id="prod-sale"
                type="number"
                min="0"
                step="0.01"
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] text-sm tabular-nums outline-none focus:ring-2 focus:ring-[#0071e3]/30"
              />
            </div>
          </div>

          {/* Live Google Search Grounding Price Check */}
          <MarketInsightPanel
            productName={name}
            category={category}
            currency={currency}
          />

          {/* Category */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="prod-category"
                className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8]"
              >
                Category
              </label>
              <button
                type="button"
                onClick={() => setShowNewCategory((prev) => !prev)}
                className="text-xs font-medium text-[#0071e3] hover:underline inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" />
                New category
              </button>
            </div>
            {showNewCategory && (
              <div className="flex gap-2 mb-2">
                <input
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="Category name"
                  className="flex-1 min-h-[40px] px-3.5 py-2 rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] text-sm outline-none focus:ring-2 focus:ring-[#0071e3]/30"
                />
                <button
                  type="button"
                  onClick={handleAddInlineCategory}
                  className="min-h-[40px] px-4 rounded-xl bg-[#1d1d1f] dark:bg-[#f5f5f7] text-white dark:text-[#09090b] text-xs font-medium"
                >
                  Add
                </button>
              </div>
            )}
            <select
              id="prod-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] text-[#1d1d1f] dark:text-[#f5f5f7] text-sm outline-none focus:ring-2 focus:ring-[#0071e3]/30"
            >
              {categories.length === 0 && <option value="General">General</option>}
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
              {categories.length > 0 && !categories.some((c) => c.name === category) && category && (
                <option value={category}>{category}</option>
              )}
            </select>
          </div>

          {/* Stock & SKU */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="prod-stock"
                className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
              >
                Stock qty (optional)
              </label>
              <input
                id="prod-stock"
                type="number"
                min="0"
                step="1"
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value)}
                placeholder="Unlimited"
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] text-sm tabular-nums outline-none focus:ring-2 focus:ring-[#0071e3]/30"
              />
            </div>
            <div>
              <label
                htmlFor="prod-sku"
                className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
              >
                SKU / code (optional)
              </label>
              <input
                id="prod-sku"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="e.g., TOTE-01"
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] text-sm outline-none focus:ring-2 focus:ring-[#0071e3]/30"
              />
            </div>
          </div>

          {/* Description */}
          <div>
            <label
              htmlFor="prod-desc"
              className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
            >
              Description
            </label>
            <textarea
              id="prod-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Size, material, colors, or delivery notes."
              className="w-full px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] text-sm outline-none focus:ring-2 focus:ring-[#0071e3]/30 resize-none"
            />
          </div>

          {/* Description Horizontal Slider (Review Photos & Videos) */}
          <div className="p-4 rounded-2xl bg-[#fbfbfd] dark:bg-[#121215] border border-black/[0.06] dark:border-white/[0.08] space-y-3">
            <div>
              <span className="block text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                Description / review media slider ({reviewMedia.length})
              </span>
              <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1aa] mt-0.5">
                Shown as a horizontal swipeable slider inside the product description — great for customer review photos or demo clips.
              </p>
            </div>

            {reviewMedia.length > 0 && (
              <div className="flex gap-2.5 overflow-x-auto pb-1 snap-x">
                {reviewMedia.map((item, idx) => (
                  <div
                    key={item.id}
                    className="w-32 shrink-0 snap-start rounded-xl overflow-hidden bg-white dark:bg-[#18181b] border border-black/[0.08] dark:border-white/[0.1]"
                  >
                    <div className="relative h-20 bg-[#f5f5f7] dark:bg-[#27272a]">
                      {item.type === 'video' ? (
                        <video
                          src={item.url}
                          muted
                          playsInline
                          preload="metadata"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ProductImage
                          src={item.url}
                          alt={item.caption || `Review media ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                      )}
                      {item.type === 'video' && (
                        <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/65 text-white text-[9px] font-semibold inline-flex items-center gap-0.5">
                          <Film className="w-2.5 h-2.5" />
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setReviewMedia((prev) => prev.filter((m) => m.id !== item.id))
                        }
                        aria-label={`Remove review media ${idx + 1}`}
                        className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/65 hover:bg-[#ff3b30] text-white flex items-center justify-center"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={item.caption || ''}
                      onChange={(e) =>
                        setReviewMedia((prev) =>
                          prev.map((m) =>
                            m.id === item.id ? {...m, caption: e.target.value} : m
                          )
                        )
                      }
                      placeholder="Short caption"
                      aria-label={`Caption for review media ${idx + 1}`}
                      className="w-full px-2 py-1.5 bg-transparent text-[10px] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] outline-none"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <input
                ref={reviewFileRef}
                type="file"
                multiple
                accept="image/*,video/mp4,video/webm,video/ogg,video/quicktime"
                onChange={(e) => void handleReviewFileChange(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingReview}
                onClick={() => reviewFileRef.current?.click()}
                className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-white dark:bg-[#27272a] border border-black/[0.08] dark:border-white/[0.1] hover:bg-[#f5f5f7] dark:hover:bg-[#3f3f46] text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7] inline-flex items-center gap-1.5"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                {uploadingReview ? 'Adding…' : 'Upload review photo / video'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="url"
                value={reviewUrlInput}
                onChange={(e) => setReviewUrlInput(e.target.value)}
                placeholder="Review image/video URL"
                aria-label="Review media URL"
                className="sm:col-span-6 min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#27272a] border border-black/[0.06] dark:border-white/[0.08] text-xs text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] outline-none"
              />
              <input
                type="text"
                value={reviewCaptionInput}
                onChange={(e) => setReviewCaptionInput(e.target.value)}
                placeholder="Caption (optional)"
                aria-label="Review media caption"
                className="sm:col-span-4 min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#27272a] border border-black/[0.06] dark:border-white/[0.08] text-xs text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] outline-none"
              />
              <button
                type="button"
                onClick={handleAddReviewUrl}
                className="sm:col-span-2 min-h-[36px] px-3 rounded-xl bg-[#1d1d1f] dark:bg-[#f5f5f7] text-white dark:text-[#09090b] text-xs font-medium"
              >
                Add
              </button>
            </div>
          </div>

          {/* Availability Toggle */}
          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#f5f5f7] dark:bg-[#27272a]">
            <div>
              <p className="text-sm font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">Available for order</p>
              <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa]">
                Turn off to mark this item as Sold Out.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={available}
              aria-label="Toggle product availability"
              onClick={() => setAvailable((prev) => !prev)}
              className={`w-12 h-7 rounded-full p-0.5 transition-colors ${
                available ? 'bg-[#34c759]' : 'bg-black/20 dark:bg-white/20'
              }`}
            >
              <span
                className={`block w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${
                  available ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              className="w-full min-h-[48px] py-3 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white font-medium text-sm shadow-sm transition-colors"
            >
              {editingProduct ? 'Save Changes' : 'Publish Product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
