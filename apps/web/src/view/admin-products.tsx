import { useRef, useState, type FormEvent } from "react";
import type { AdminProduct, ProductImage } from "@orderflow/shared";
import {
  useAdminProducts,
  useCreateProduct,
  useUpdateImage,
  useUpdateProduct,
  useUploadImages
} from "../controller/admin.js";
import { imageUrl } from "../model/storefront-api.js";
import { StockReport } from "./stock-report.js";
import type { ProductForm } from "../model/admin-api.js";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 5;

const EMPTY_FORM: ProductForm = {
  title: "",
  description: "",
  price_pkr: "",
  availability: "AVAILABLE"
};

const AVAILABILITY_TEXT: Record<ProductForm["availability"], string> = {
  AVAILABLE: "Available",
  HIDDEN: "Hidden (not listed)",
  OUT_OF_STOCK: "Out of stock (listed, cannot be ordered)"
};

export function ProductsSection() {
  const [page, setPage] = useState(1);
  const products = useAdminProducts(page);
  const data = products.data;
  const lastPage = data
    ? Math.max(1, Math.ceil(data.total / data.page_size))
    : 1;

  return (
    <section className="card" aria-labelledby="products-heading">
      <h2 id="products-heading">Products</h2>
      <p className="hint">
        Add products and photos here. Photos can be taken with the phone camera
        or chosen from the gallery. Prices changed here apply to new orders
        only.
      </p>
      <NewProductForm />
      {products.isPending && (
        <p className="status-message" role="status">
          Loading products…
        </p>
      )}
      {products.isError && !data && (
        <p className="form-error" role="alert">
          Products could not be loaded. Refresh the page to try again.
        </p>
      )}
      {data && (
        <>
          <ul className="admin-list">
            {data.items.map((product) => (
              <ProductRow key={product.id} product={product} />
            ))}
          </ul>
          <div className="pager">
            <button
              className="button button-outline"
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1}
            >
              Newer
            </button>
            <span role="status">
              Page {data.page} of {lastPage}
            </span>
            <button
              className="button button-outline"
              type="button"
              onClick={() => setPage((current) => current + 1)}
              disabled={page >= lastPage}
            >
              Older
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function NewProductForm() {
  const [form, setForm] = useState<ProductForm>(EMPTY_FORM);
  const create = useCreateProduct();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate(form, { onSuccess: () => setForm(EMPTY_FORM) });
  };

  return (
    <form className="admin-form" onSubmit={submit} aria-label="New product">
      <h3>New product</h3>
      <ProductFields form={form} onChange={setForm} idPrefix="new" />
      <div className="admin-actions">
        <button
          className="button button-primary"
          type="submit"
          disabled={create.isPending}
        >
          {create.isPending ? "Adding…" : "Add product"}
        </button>
        {create.isError && (
          <span className="form-error" role="alert">
            {create.error.message}
          </span>
        )}
        {create.isSuccess && <span role="status">Product added.</span>}
      </div>
    </form>
  );
}

function ProductFields({
  form,
  onChange,
  idPrefix
}: {
  form: ProductForm;
  onChange: (next: ProductForm) => void;
  idPrefix: string;
}) {
  return (
    <div className="admin-fields">
      <label htmlFor={`${idPrefix}-title`}>
        Title
        <input
          id={`${idPrefix}-title`}
          value={form.title}
          maxLength={200}
          required
          onChange={(event) => onChange({ ...form, title: event.target.value })}
        />
      </label>
      <label htmlFor={`${idPrefix}-price`}>
        Price (PKR)
        <input
          id={`${idPrefix}-price`}
          value={form.price_pkr}
          inputMode="decimal"
          pattern="[0-9]{1,10}(\.[0-9]{1,2})?"
          title="An amount such as 1500 or 1500.50"
          required
          onChange={(event) =>
            onChange({ ...form, price_pkr: event.target.value })
          }
        />
      </label>
      <label htmlFor={`${idPrefix}-availability`}>
        Availability
        <select
          id={`${idPrefix}-availability`}
          value={form.availability}
          onChange={(event) =>
            onChange({
              ...form,
              availability: event.target.value as ProductForm["availability"]
            })
          }
        >
          {Object.entries(AVAILABILITY_TEXT).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </label>
      <label htmlFor={`${idPrefix}-description`} className="admin-wide">
        Description
        <textarea
          id={`${idPrefix}-description`}
          value={form.description}
          maxLength={2000}
          rows={3}
          required
          onChange={(event) =>
            onChange({ ...form, description: event.target.value })
          }
        />
      </label>
    </div>
  );
}

function ProductRow({ product }: { product: AdminProduct }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<ProductForm>({
    title: product.title,
    description: product.description,
    price_pkr: product.price_pkr,
    availability: product.availability
  });
  const update = useUpdateProduct();

  const save = (event: FormEvent) => {
    event.preventDefault();
    update.mutate(
      { id: product.id, form },
      { onSuccess: () => setEditing(false) }
    );
  };

  return (
    <li className="admin-item" data-testid="admin-product">
      <header className="outbox-head">
        <strong>{product.title}</strong>
        <span className="pill">{AVAILABILITY_TEXT[product.availability]}</span>
      </header>
      <p className="hint">
        {product.sku} · PKR {product.price_pkr}
      </p>
      {editing ? (
        <form
          className="admin-form"
          onSubmit={save}
          aria-label={`Edit ${product.title}`}
        >
          <ProductFields
            form={form}
            onChange={setForm}
            idPrefix={`edit-${product.id}`}
          />
          <div className="admin-actions">
            <button
              className="button button-primary"
              type="submit"
              disabled={update.isPending}
            >
              {update.isPending ? "Saving…" : "Save changes"}
            </button>
            <button
              className="button button-outline"
              type="button"
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
            {update.isError && (
              <span className="form-error" role="alert">
                {update.error.message}
              </span>
            )}
          </div>
        </form>
      ) : (
        <button
          className="button button-outline"
          type="button"
          onClick={() => setEditing(true)}
        >
          Edit {product.title}
        </button>
      )}
      {product.availability === "AVAILABLE" && (
        <StockReport productId={product.id} title={product.title} />
      )}
      <PhotoManager product={product} />
    </li>
  );
}

function PhotoManager({ product }: { product: AdminProduct }) {
  const upload = useUploadImages();
  const change = useUpdateImage();
  const [problem, setProblem] = useState<string | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const active = product.images.filter((image) => image.is_active).length;

  const choose = (list: FileList | null) => {
    setProblem(null);
    const files = Array.from(list ?? []);
    if (files.length === 0) return;
    if (files.length > MAX_FILES) {
      setProblem(`Choose at most ${MAX_FILES} photos at a time.`);
    } else if (files.some((file) => file.size > MAX_BYTES)) {
      setProblem("Each photo must be 5 MB or smaller.");
    } else {
      upload.mutate({ id: product.id, files });
    }
    if (camera.current) camera.current.value = "";
    if (gallery.current) gallery.current.value = "";
  };

  const move = (image: ProductImage, direction: -1 | 1) => {
    const index = product.images.findIndex((entry) => entry.id === image.id);
    const neighbour = product.images[index + direction];
    if (!neighbour) return;
    change.mutate({
      id: product.id,
      imageId: image.id,
      change: { sort_order: neighbour.sort_order }
    });
    change.mutate({
      id: product.id,
      imageId: neighbour.id,
      change: { sort_order: image.sort_order }
    });
  };

  return (
    <div className="photo-manager">
      <h4>Photos ({active} of 10 active)</h4>
      <div className="photo-controls">
        <label className="button button-outline">
          Take photo
          <input
            ref={camera}
            className="visually-hidden"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(event) => choose(event.target.files)}
          />
        </label>
        <label className="button button-outline">
          Choose from gallery
          <input
            ref={gallery}
            className="visually-hidden"
            type="file"
            accept="image/*"
            multiple
            onChange={(event) => choose(event.target.files)}
          />
        </label>
        {upload.isPending && <span role="status">Uploading…</span>}
      </div>
      {problem && (
        <p className="form-error" role="alert">
          {problem}
        </p>
      )}
      {upload.isError && (
        <p className="form-error" role="alert">
          {upload.error.message}
        </p>
      )}
      {change.isError && (
        <p className="form-error" role="alert">
          {change.error.message}
        </p>
      )}
      {product.images.length === 0 ? (
        <p className="hint">No photos yet.</p>
      ) : (
        <ul className="photo-list">
          {product.images.map((image, index) => (
            <li key={image.id} className={image.is_active ? "" : "is-inactive"}>
              <img
                src={imageUrl(image.path)}
                alt={`${product.title}, photo ${index + 1}`}
              />
              <span className="pill">
                {image.is_active ? "Shown" : "Hidden"}
              </span>
              <div className="photo-actions">
                <button
                  className="button button-outline"
                  type="button"
                  disabled={index === 0 || change.isPending}
                  onClick={() => move(image, -1)}
                  aria-label={`Move photo ${index + 1} earlier`}
                >
                  Earlier
                </button>
                <button
                  className="button button-outline"
                  type="button"
                  disabled={
                    index === product.images.length - 1 || change.isPending
                  }
                  onClick={() => move(image, 1)}
                  aria-label={`Move photo ${index + 1} later`}
                >
                  Later
                </button>
                <button
                  className="button button-outline"
                  type="button"
                  disabled={change.isPending}
                  onClick={() =>
                    change.mutate({
                      id: product.id,
                      imageId: image.id,
                      change: { is_active: !image.is_active }
                    })
                  }
                >
                  {image.is_active ? "Deactivate" : "Reactivate"}
                  <span className="visually-hidden"> photo {index + 1}</span>
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
