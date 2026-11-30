import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createHomeServiceProvider,
  readHomeServiceProviders,
  resizeHomeServiceProviderImage,
  updateHouseHelpProviderProfile,
} from "@/lib/home-service-providers";
import {
  houseHelpVerificationKeys,
  type DemoHomeServiceProvider,
  type HouseHelpReport,
  type HouseHelpVerificationKey,
} from "@/lib/home-services";
import { homeServiceCategories, type HomeServiceId } from "@/lib/home-service-categories";
import { dataSource } from "@/lib/data-source";
import { formatUGX } from "@/lib/rent";

const verificationLabels: Record<HouseHelpVerificationKey, string> = {
  idChecked: "ID checked",
  phoneVerified: "Phone verified",
  referencesChecked: "References checked",
  backgroundCheck: "Background check",
};

export function ServiceProvidersPanel({
  reports = [],
  onReviewReport,
}: {
  reports?: HouseHelpReport[];
  onReviewReport?: (reportId: string) => void;
}) {
  const [providers, setProviders] = useState<DemoHomeServiceProvider[]>(
    () => dataSource.demoHomeServiceProviders,
  );
  const [serviceId, setServiceId] = useState<HomeServiceId>(homeServiceCategories[0].id);
  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [minimumPrice, setMinimumPrice] = useState("");
  const [maximumPrice, setMaximumPrice] = useState("");
  const [priceUnit, setPriceUnit] = useState("per visit");
  const [imageDataUrl, setImageDataUrl] = useState<string>();
  const [imageLoading, setImageLoading] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      setProviders(readHomeServiceProviders());
    } catch (error) {
      console.error("Could not load service providers.", error);
      toast.error("Service providers could not be loaded.", {
        description: error instanceof Error ? error.message : "Check browser storage and retry.",
      });
    }
  }, []);

  async function uploadImage(file: File | undefined) {
    if (!file) return;
    setImageLoading(true);
    try {
      setImageDataUrl(await resizeHomeServiceProviderImage(file));
    } catch (error) {
      toast.error("Provider image could not be added.", {
        description: error instanceof Error ? error.message : "Choose another image and retry.",
      });
    } finally {
      if (imageInput.current) imageInput.current.value = "";
      setImageLoading(false);
    }
  }

  const addProvider = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const min = Number(minimumPrice);
    const max = Number(maximumPrice);
    try {
      const provider = createHomeServiceProvider({
        serviceId,
        name,
        area,
        minimumPrice: min,
        maximumPrice: max,
        priceUnit,
        ...(imageDataUrl ? { imageDataUrl } : {}),
      });
      setProviders((current) => [...current, provider]);
      setName("");
      setArea("");
      setMinimumPrice("");
      setMaximumPrice("");
      setImageDataUrl(undefined);
      toast.success("Service provider added", {
        description: `${provider.name} is now listed in the tenant services directory.`,
      });
    } catch (error) {
      toast.error("Service provider could not be added.", {
        description: error instanceof Error ? error.message : "Check the details and try again.",
      });
    }
  };

  function reviewProviderVerification(
    provider: DemoHomeServiceProvider,
    key: HouseHelpVerificationKey,
  ) {
    const profile = provider.houseHelpProfile;
    if (!profile || !profile.verificationRequests.includes(key)) return;
    try {
      updateHouseHelpProviderProfile(provider.id, {
        ...profile,
        verification: {
          ...profile.verification,
          [key]: {
            reviewedAt: new Date().toISOString(),
            reviewedBy: "Propatiz admin demo",
          },
        },
      });
      setProviders(readHomeServiceProviders());
      toast.success(`${verificationLabels[key]} recorded after admin review.`);
    } catch (error) {
      toast.error("Verification review could not be saved.", {
        description: error instanceof Error ? error.message : "Retry the review.",
      });
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-eyebrow text-primary">Tenant services directory</p>
        <h1 className="mt-1 text-2xl font-bold text-primary-deep sm:text-3xl">Service providers</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Add local providers and indicative prices. New listings appear in the tenant and landlord
          service directories. House-help profiles join through the provider portal and are reviewed
          below.
        </p>
      </header>

      <form className="surface grid gap-4 p-4 sm:p-5 lg:grid-cols-2" onSubmit={addProvider}>
        <div className="lg:col-span-2">
          <h2 className="font-bold text-primary-deep">Create a service provider</h2>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="provider-category">Service category</Label>
          <select
            id="provider-category"
            className="h-11 rounded-md border border-input bg-card px-3 text-sm"
            value={serviceId}
            onChange={(event) => {
              const service = homeServiceCategories.find((item) => item.id === event.target.value);
              if (service) setServiceId(service.id);
            }}
          >
            {homeServiceCategories
              .filter((service) => service.id !== "house-help")
              .map((service) => (
                <option key={service.id} value={service.id}>
                  {service.label}
                </option>
              ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="provider-name">Provider or business name</Label>
          <Input
            id="provider-name"
            className="h-11"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            required
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="provider-area">Service area</Label>
          <Input
            id="provider-area"
            className="h-11"
            value={area}
            onChange={(event) => setArea(event.target.value)}
            placeholder="e.g. Ntinda"
            maxLength={100}
            required
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="provider-minimum-price">Minimum price (UGX)</Label>
            <Input
              id="provider-minimum-price"
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              className="h-11"
              value={minimumPrice}
              onChange={(event) => setMinimumPrice(event.target.value)}
              required
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="provider-maximum-price">Maximum price (UGX)</Label>
            <Input
              id="provider-maximum-price"
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              className="h-11"
              value={maximumPrice}
              onChange={(event) => setMaximumPrice(event.target.value)}
              required
            />
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="provider-price-unit">Price basis</Label>
          <select
            id="provider-price-unit"
            className="h-11 rounded-md border border-input bg-card px-3 text-sm"
            value={priceUnit}
            onChange={(event) => setPriceUnit(event.target.value)}
          >
            <option value="per visit">Per visit</option>
            <option value="per month">Per month</option>
            <option value="per delivery">Per delivery</option>
            <option value="per move">Per move</option>
            <option value="per item">Per item</option>
          </select>
        </div>
        <div className="grid gap-2 lg:col-span-2">
          <Label htmlFor="provider-image">Provider image (optional)</Label>
          <div className="flex flex-wrap items-center gap-3">
            <Input
              ref={imageInput}
              id="provider-image"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="min-h-11 min-w-0 flex-1"
              onChange={(event) => void uploadImage(event.target.files?.[0])}
            />
            {imageDataUrl && (
              <>
                <img
                  src={imageDataUrl}
                  alt={`${name || "Provider"} preview`}
                  className="size-16 rounded-lg border object-cover"
                />
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => setImageDataUrl(undefined)}
                >
                  Remove image
                </Button>
              </>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            JPG, PNG, or WebP up to 3 MB. Images are resized for the browser demo.
          </p>
        </div>
        <div className="flex items-end lg:col-span-2 lg:justify-end">
          <Button type="submit" className="min-h-11 w-full sm:w-auto" disabled={imageLoading}>
            {imageLoading ? "Preparing image..." : "Add service provider"}
          </Button>
        </div>
      </form>

      <section className="surface space-y-3 p-4 sm:p-5" aria-labelledby="house-help-review-title">
        <div>
          <h2 id="house-help-review-title" className="font-bold text-primary-deep">
            House-help verification review queue
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Verify evidence outside the app before marking a check complete. National ID numbers are
            not stored in these profiles.
          </p>
        </div>
        {providers.filter(
          (provider) =>
            provider.serviceId === "house-help" &&
            provider.houseHelpProfile?.directoryConsent === true,
        ).length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No house-help profiles have been submitted.
          </p>
        ) : (
          <ul className="space-y-3">
            {providers
              .filter(
                (provider) =>
                  provider.serviceId === "house-help" &&
                  provider.houseHelpProfile?.directoryConsent === true,
              )
              .map((provider) => {
                const profile = provider.houseHelpProfile;
                if (!profile) return null;
                return (
                  <li key={provider.id} className="space-y-3 rounded-lg border p-3">
                    <div className="flex items-center gap-3">
                      {provider.imageDataUrl && (
                        <img
                          src={provider.imageDataUrl}
                          alt=""
                          className="size-12 rounded-lg object-cover"
                        />
                      )}
                      <div>
                        <p className="font-semibold">
                          {provider.name} · {provider.area}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {profile.phone} · consented to directory display
                        </p>
                      </div>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {houseHelpVerificationKeys
                        .filter((key) => profile.verificationRequests.includes(key))
                        .map((key) => {
                          const reviewed = profile.verification[key];
                          return (
                            <div
                              key={key}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/50 p-2 text-sm"
                            >
                              <span>{verificationLabels[key]}</span>
                              {reviewed ? (
                                <span className="text-xs text-success-ink">
                                  Reviewed{" "}
                                  {new Date(reviewed.reviewedAt).toLocaleDateString("en-UG")}
                                </span>
                              ) : (
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="min-h-11"
                                  onClick={() => reviewProviderVerification(provider, key)}
                                >
                                  Mark checked
                                </Button>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  </li>
                );
              })}
          </ul>
        )}
      </section>

      <section className="surface space-y-3 p-4 sm:p-5" aria-labelledby="house-help-reports-title">
        <h2 id="house-help-reports-title" className="font-bold text-primary-deep">
          House-help reports
        </h2>
        {reports.length === 0 ? (
          <p className="text-sm text-muted-foreground">No reports are awaiting admin review.</p>
        ) : (
          <ul className="space-y-2">
            {reports.map((report) => (
              <li
                key={report.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
              >
                <div>
                  <p className="font-semibold">
                    {report.providerName} · {report.tenant}
                  </p>
                  <p className="text-sm">{report.reason}</p>
                  <time className="text-xs text-muted-foreground">
                    {new Date(report.createdAt).toLocaleString("en-UG")}
                  </time>
                </div>
                {report.status === "pending" && onReviewReport ? (
                  <Button
                    type="button"
                    className="min-h-11"
                    onClick={() => onReviewReport(report.id)}
                  >
                    Mark reviewed
                  </Button>
                ) : (
                  <span className="text-sm text-muted-foreground">{report.status}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="surface overflow-hidden">
        <div className="border-b border-border px-4 py-4 sm:px-5">
          <h2 className="font-bold text-primary-deep">Current directory</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {providers.length} provider listings · saved for this browser demo
          </p>
        </div>
        <ul className="divide-y divide-border">
          {providers
            .filter(
              (provider) =>
                provider.serviceId !== "house-help" ||
                provider.houseHelpProfile?.directoryConsent === true,
            )
            .map((provider) => {
              const category = homeServiceCategories.find(
                (service) => service.id === provider.serviceId,
              );
              return (
                <li
                  key={provider.id}
                  className="flex flex-col gap-2 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {provider.imageDataUrl && (
                      <img
                        src={provider.imageDataUrl}
                        alt=""
                        className="size-12 shrink-0 rounded-lg border object-cover"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold">{provider.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {category?.label} · {provider.area}
                      </p>
                    </div>
                  </div>
                  <p className="figure text-sm font-semibold text-primary-deep">
                    {formatUGX(provider.minimumPrice)}–{formatUGX(provider.maximumPrice)}{" "}
                    <span className="font-normal text-muted-foreground">{provider.priceUnit}</span>
                  </p>
                </li>
              );
            })}
        </ul>
        <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground sm:px-5">
          Ratings and prices are indicative. Calls and WhatsApp messages remain demo-only.
        </p>
      </section>
    </div>
  );
}
