import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { BadgeCheck, CalendarDays, Clock3, LogOut, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  houseHelpServiceTypes,
  houseHelpVerificationKeys,
  type DemoHomeServiceProvider,
  type HouseHelpBooking,
  type HouseHelpProviderProfile,
  type HouseHelpReview,
  type HouseHelpServiceType,
  type HouseHelpVerificationKey,
} from "@/lib/home-services";
import { canRevealHouseHelpPhone, transitionHouseHelpBooking } from "@/lib/house-help";
import {
  createHomeServiceProvider,
  readHomeServiceProviders,
  resizeHomeServiceProviderImage,
  updateHouseHelpProviderProfile,
} from "@/lib/home-service-providers";
import { useRentDemoData } from "@/lib/useRentDemoData";
import { normalizeAuthPhone } from "@/lib/auth/auth-service";
import { formatUGX } from "@/lib/rent";

const providerSessionKey = "propatiz-demo-house-help-provider";
const weekdays = [
  { day: 1, label: "Monday" },
  { day: 2, label: "Tuesday" },
  { day: 3, label: "Wednesday" },
  { day: 4, label: "Thursday" },
  { day: 5, label: "Friday" },
  { day: 6, label: "Saturday" },
  { day: 0, label: "Sunday" },
];
const verificationLabels: Record<HouseHelpVerificationKey, string> = {
  idChecked: "ID checked",
  phoneVerified: "Phone verified",
  referencesChecked: "References checked",
  backgroundCheck: "Background check",
};

export const Route = createFileRoute("/house-help-provider")({
  component: HouseHelpProviderPage,
});

function HouseHelpProviderPage() {
  const { data, setData, loaded } = useRentDemoData();
  const [providers, setProviders] = useState<DemoHomeServiceProvider[]>([]);
  const [providerId, setProviderId] = useState("");

  useEffect(() => {
    try {
      const currentProviders = readHomeServiceProviders();
      setProviders(currentProviders);
      const storedId = localStorage.getItem(providerSessionKey);
      if (storedId && currentProviders.some((item) => item.id === storedId)) {
        setProviderId(storedId);
      }
    } catch (error) {
      toast.error("Provider profiles could not be loaded.", {
        description: error instanceof Error ? error.message : "Check browser storage and retry.",
      });
    }
  }, []);

  const activeProvider = providers.find(
    (provider) => provider.id === providerId && provider.houseHelpProfile,
  );
  const bookings = useMemo(
    () =>
      data.houseHelpBookings
        .filter((booking) => booking.providerId === activeProvider?.id)
        .sort((left, right) => left.scheduledDate.localeCompare(right.scheduledDate)),
    [activeProvider?.id, data.houseHelpBookings],
  );
  const reviews = data.houseHelpReviews.filter(
    (review) => review.providerId === activeProvider?.id,
  );

  function signInDemo(provider: DemoHomeServiceProvider) {
    localStorage.setItem(providerSessionKey, provider.id);
    setProviderId(provider.id);
  }

  function signOut() {
    localStorage.removeItem(providerSessionKey);
    setProviderId("");
  }

  function updateBooking(booking: HouseHelpBooking, status: "Accepted" | "Declined" | "Completed") {
    try {
      const updated = transitionHouseHelpBooking(
        booking,
        status,
        "provider",
        status === "Accepted"
          ? "Provider accepted the requested date, tasks and rate."
          : status === "Declined"
            ? "Provider declined the requested booking."
            : "Provider marked the service complete.",
      );
      setData((current) => ({
        ...current,
        houseHelpBookings: current.houseHelpBookings.map((item) =>
          item.id === booking.id ? updated : item,
        ),
      }));
      toast.success(
        status === "Accepted"
          ? "Booking accepted. The tenant will review and confirm the agreed plan."
          : status === "Declined"
            ? "Booking declined."
            : "Booking marked complete.",
      );
    } catch (error) {
      toast.error("Booking status could not be updated.", {
        description: error instanceof Error ? error.message : "Refresh and try again.",
      });
    }
  }

  function replyToReview(review: HouseHelpReview, reply: string) {
    const cleanReply = reply.trim();
    if (!cleanReply) {
      toast.error("Write a reply before saving.");
      return;
    }
    setData((current) => ({
      ...current,
      houseHelpReviews: current.houseHelpReviews.map((item) =>
        item.id === review.id ? { ...item, providerReply: cleanReply } : item,
      ),
    }));
    toast.success("Reply saved.");
  }

  if (!loaded || providers.length === 0) {
    return (
      <main className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
        <Link className="text-sm font-semibold text-primary underline" to="/tenant">
          Back to tenant services
        </Link>
        <p>{loaded ? "Loading provider directory…" : "Loading provider portal…"}</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl space-y-5 p-4 pb-10 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-eyebrow text-primary">House help · provider portal</p>
          <h1 className="mt-1 text-2xl font-bold text-primary-deep">Your provider workspace</h1>
        </div>
        <Link className="text-sm font-semibold text-primary underline" to="/tenant">
          Tenant services
        </Link>
      </header>
      <p className="rounded-xl border border-primary/15 bg-primary-soft/60 p-4 text-sm text-primary-deep">
        Propatiz connects tenants and independent providers; Propatiz does not employ providers. No
        wages or payments are processed here. Only the agreed rate is recorded.
      </p>
      {activeProvider?.houseHelpProfile ? (
        <ProviderWorkspace
          provider={activeProvider}
          bookings={bookings}
          reviews={reviews}
          onSignOut={signOut}
          onSaveProfile={(profile) => {
            try {
              updateHouseHelpProviderProfile(activeProvider.id, profile);
              setProviders(readHomeServiceProviders());
              toast.success("Provider profile updated.");
            } catch (error) {
              toast.error("Availability could not be saved.", {
                description: error instanceof Error ? error.message : "Try again.",
              });
            }
          }}
          onBookingAction={updateBooking}
          onReply={replyToReview}
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <ProviderSignup
            onCreated={(provider) => {
              setProviders(readHomeServiceProviders());
              signInDemo(provider);
            }}
          />
          <section className="surface space-y-3 p-4 sm:p-5">
            <h2 className="font-bold text-primary-deep">Demo provider sign-in</h2>
            <p className="text-sm text-muted-foreground">
              Choose a profile already saved in this browser. This mock sign-in is for the demo
              only.
            </p>
            <ul className="space-y-2">
              {providers
                .filter(
                  (provider) =>
                    provider.serviceId === "house-help" &&
                    provider.houseHelpProfile?.directoryConsent === true,
                )
                .map((provider) => (
                  <li
                    key={provider.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
                  >
                    <span className="font-semibold">{provider.name}</span>
                    <Button className="min-h-11" onClick={() => signInDemo(provider)}>
                      Continue as provider
                    </Button>
                  </li>
                ))}
            </ul>
          </section>
        </div>
      )}
    </main>
  );
}

function ProviderSignup({ onCreated }: { onCreated: (provider: DemoHomeServiceProvider) => void }) {
  const imageInput = useRef<HTMLInputElement>(null);
  const [firstName, setFirstName] = useState("");
  const [phone, setPhone] = useState("");
  const [area, setArea] = useState("");
  const [services, setServices] = useState<HouseHelpServiceType[]>(["Cleaning", "Part-time"]);
  const [languages, setLanguages] = useState("Luganda, English");
  const [yearsExperience, setYearsExperience] = useState("1");
  const [minimumRate, setMinimumRate] = useState("");
  const [maximumRate, setMaximumRate] = useState("");
  const [weeklyAvailability, setWeeklyAvailability] = useState<number[]>([1, 2, 3, 4, 5]);
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  const [dateDraft, setDateDraft] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState<string>();
  const [verificationRequests, setVerificationRequests] = useState<HouseHelpVerificationKey[]>([
    ...houseHelpVerificationKeys,
  ]);
  const [consent, setConsent] = useState(false);
  const [uploading, setUploading] = useState(false);

  async function uploadPhoto(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try {
      setImageDataUrl(await resizeHomeServiceProviderImage(file));
    } catch (error) {
      toast.error("Profile photo could not be prepared.", {
        description: error instanceof Error ? error.message : "Choose another photo.",
      });
    } finally {
      if (imageInput.current) imageInput.current.value = "";
      setUploading(false);
    }
  }

  function toggleService(service: HouseHelpServiceType) {
    setServices((current) =>
      current.includes(service)
        ? current.filter((item) => item !== service)
        : [...current, service],
    );
  }

  function toggleWeekday(day: number) {
    setWeeklyAvailability((current) =>
      current.includes(day) ? current.filter((item) => item !== day) : [...current, day],
    );
  }

  function toggleVerificationRequest(key: HouseHelpVerificationKey) {
    setVerificationRequests((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );
  }

  function addAvailableDate() {
    if (!dateDraft) return;
    setAvailableDates((current) => [...new Set([...current, dateDraft])].sort());
    setDateDraft("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedPhone = normalizeAuthPhone(phone);
    const parsedLanguages = languages
      .split(",")
      .map((language) => language.trim())
      .filter(Boolean);
    if (!normalizedPhone || !imageDataUrl || !consent || services.length === 0) {
      toast.error("Add a valid Uganda phone, photo, at least one service, and directory consent.");
      return;
    }
    if (weeklyAvailability.length === 0 && availableDates.length === 0) {
      toast.error("Add at least one regular available day or specific date.");
      return;
    }
    if (parsedLanguages.length === 0) {
      toast.error("Add at least one language.");
      return;
    }
    const profile: HouseHelpProviderProfile = {
      phone: normalizedPhone,
      services,
      languages: parsedLanguages,
      yearsExperience: Number(yearsExperience),
      weeklyAvailability,
      availableDates,
      directoryConsent: true,
      submittedAt: new Date().toISOString(),
      verificationRequests,
      verification: {},
    };
    try {
      const provider = createHomeServiceProvider({
        serviceId: "house-help",
        name: firstName.trim(),
        area,
        minimumPrice: Number(minimumRate),
        maximumPrice: Number(maximumRate),
        priceUnit: "per day",
        imageDataUrl,
        houseHelpProfile: profile,
      });
      localStorage.setItem(providerSessionKey, provider.id);
      onCreated(provider);
      toast.success("Provider profile created", {
        description: "Your listing will show verification badges only after admin review.",
      });
    } catch (error) {
      toast.error("Provider profile could not be created.", {
        description: error instanceof Error ? error.message : "Check the details and retry.",
      });
    }
  }

  return (
    <form className="surface space-y-4 p-4 sm:p-5" onSubmit={submit}>
      <h2 className="font-bold text-primary-deep">Create a house-help profile</h2>
      <p className="text-sm text-muted-foreground">
        Do not enter a national ID number. Verification is reviewed outside this demo.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="First name">
          <Input
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
            required
          />
        </Field>
        <Field label="Phone">
          <Input
            type="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="0772 123 456"
            required
          />
        </Field>
        <Field label="Area">
          <Input
            value={area}
            onChange={(event) => setArea(event.target.value)}
            placeholder="e.g. Ntinda"
            required
          />
        </Field>
        <Field label="Years of experience">
          <Input
            type="number"
            min="0"
            max="60"
            step="1"
            value={yearsExperience}
            onChange={(event) => setYearsExperience(event.target.value)}
            required
          />
        </Field>
        <Field label="Rate per day (UGX) · minimum">
          <Input
            type="number"
            min="1"
            step="1"
            value={minimumRate}
            onChange={(event) => setMinimumRate(event.target.value)}
            required
          />
        </Field>
        <Field label="Rate per day (UGX) · maximum">
          <Input
            type="number"
            min="1"
            step="1"
            value={maximumRate}
            onChange={(event) => setMaximumRate(event.target.value)}
            required
          />
        </Field>
      </div>
      <Field label="Profile photo (JPG, PNG or WebP, max 3 MB)">
        <Input
          ref={imageInput}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="min-h-11"
          onChange={(event) => void uploadPhoto(event.target.files?.[0])}
        />
        {imageDataUrl && (
          <img
            src={imageDataUrl}
            alt="House-help profile preview"
            className="mt-2 size-20 rounded-xl border object-cover"
          />
        )}
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Services offered</legend>
        <div className="grid grid-cols-2 gap-2">
          {houseHelpServiceTypes.map((service) => (
            <label key={service} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={services.includes(service)}
                onChange={() => toggleService(service)}
              />
              {service}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Languages (comma-separated)">
        <Input value={languages} onChange={(event) => setLanguages(event.target.value)} required />
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Regular weekly availability</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {weekdays.map(({ day, label }) => (
            <label key={day} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={weeklyAvailability.includes(day)}
                onChange={() => toggleWeekday(day)}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Additional available dates">
        <div className="flex flex-wrap gap-2">
          <Input
            type="date"
            value={dateDraft}
            onChange={(event) => setDateDraft(event.target.value)}
            className="min-h-11 min-w-0 flex-1"
          />
          <Button type="button" variant="outline" className="min-h-11" onClick={addAvailableDate}>
            Add date
          </Button>
        </div>
        {availableDates.length > 0 && (
          <p className="text-xs text-muted-foreground">{availableDates.join(", ")}</p>
        )}
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Request these admin verification reviews</legend>
        <p className="text-xs text-muted-foreground">
          Admins must review each item before its badge appears. No ID numbers are collected here.
        </p>
        <div className="grid gap-1 sm:grid-cols-2">
          {houseHelpVerificationKeys.map((key) => (
            <label key={key} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={verificationRequests.includes(key)}
                onChange={() => toggleVerificationRequest(key)}
              />
              {verificationLabels[key]}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex min-h-12 items-start gap-3 rounded-lg border p-3 text-sm">
        <input
          type="checkbox"
          checked={consent}
          onChange={(event) => setConsent(event.target.checked)}
          required
          className="mt-1"
        />
        <span>
          I consent to showing my first name, photo, area, services, languages, experience,
          availability and rate range in the tenant directory.
        </span>
      </label>
      <Button type="submit" className="min-h-11 w-full" disabled={uploading || !imageDataUrl}>
        {uploading ? "Preparing photo…" : "Create profile and open provider portal"}
      </Button>
    </form>
  );
}

function ProviderWorkspace({
  provider,
  bookings,
  reviews,
  onSignOut,
  onSaveProfile,
  onBookingAction,
  onReply,
}: {
  provider: DemoHomeServiceProvider;
  bookings: HouseHelpBooking[];
  reviews: HouseHelpReview[];
  onSignOut: () => void;
  onSaveProfile: (profile: HouseHelpProviderProfile) => void;
  onBookingAction: (
    booking: HouseHelpBooking,
    status: "Accepted" | "Declined" | "Completed",
  ) => void;
  onReply: (review: HouseHelpReview, reply: string) => void;
}) {
  const profile = provider.houseHelpProfile;
  const [dateDraft, setDateDraft] = useState("");
  const [availableDates, setAvailableDates] = useState(profile?.availableDates ?? []);
  const [weeklyAvailability, setWeeklyAvailability] = useState(profile?.weeklyAvailability ?? []);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  if (!profile) return null;
  const activeProfile = profile;

  function saveAvailability() {
    const updatedProfile: HouseHelpProviderProfile = {
      phone: activeProfile.phone,
      services: activeProfile.services,
      languages: activeProfile.languages,
      yearsExperience: activeProfile.yearsExperience,
      weeklyAvailability,
      availableDates,
      directoryConsent: activeProfile.directoryConsent,
      submittedAt: activeProfile.submittedAt,
      verificationRequests: activeProfile.verificationRequests,
      verification: activeProfile.verification,
    };
    onSaveProfile(updatedProfile);
  }

  return (
    <>
      <section className="surface flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <img src={provider.imageDataUrl} alt="" className="size-16 rounded-xl object-cover" />
          <div className="min-w-0">
            <h2 className="font-bold">
              {provider.name} · {provider.area}
            </h2>
            <p className="text-sm text-muted-foreground">
              {profile.services.join(", ")} · {profile.yearsExperience} years experience
            </p>
            <p className="figure text-sm font-semibold">
              {formatUGX(provider.minimumPrice)}–{formatUGX(provider.maximumPrice)} per day
            </p>
          </div>
        </div>
        <Button type="button" variant="outline" className="min-h-11" onClick={onSignOut}>
          <LogOut className="mr-2 size-4" aria-hidden /> Sign out
        </Button>
        <div className="w-full border-t pt-3">
          <p className="text-sm text-muted-foreground">
            {profile.directoryConsent
              ? "Your profile is visible in the tenant directory."
              : "Your profile is hidden from the tenant directory."}
          </p>
          <Button
            type="button"
            variant="outline"
            className="mt-2 min-h-11"
            onClick={() =>
              onSaveProfile({ ...profile, directoryConsent: !profile.directoryConsent })
            }
          >
            {profile.directoryConsent
              ? "Hide profile from tenants"
              : "Show profile in tenant directory"}
          </Button>
        </div>
      </section>

      <section
        className="surface space-y-3 p-4 sm:p-5"
        aria-labelledby="provider-availability-title"
      >
        <h2 id="provider-availability-title" className="flex items-center gap-2 font-bold">
          <CalendarDays size={18} aria-hidden /> Availability calendar
        </h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {weekdays.map(({ day, label }) => (
            <label key={day} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={weeklyAvailability.includes(day)}
                onChange={() =>
                  setWeeklyAvailability((current) =>
                    current.includes(day)
                      ? current.filter((item) => item !== day)
                      : [...current, day],
                  )
                }
              />
              {label}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Input
            aria-label="Add available date"
            type="date"
            className="min-h-11 min-w-0 flex-1"
            value={dateDraft}
            onChange={(event) => setDateDraft(event.target.value)}
          />
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => {
              if (!dateDraft) return;
              setAvailableDates((current) => [...new Set([...current, dateDraft])].sort());
              setDateDraft("");
            }}
          >
            Add date
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            Extra dates: {availableDates.length ? availableDates.join(", ") : "none"}
          </p>
          <Button type="button" className="min-h-11" onClick={saveAvailability}>
            Save availability
          </Button>
        </div>
      </section>

      <section className="surface space-y-3 p-4 sm:p-5" aria-labelledby="provider-bookings-title">
        <h2 id="provider-bookings-title" className="flex items-center gap-2 font-bold">
          <Clock3 size={18} aria-hidden /> Booking requests and reminders
        </h2>
        {bookings.length === 0 ? (
          <p className="text-sm text-muted-foreground">No house-help bookings yet.</p>
        ) : (
          <ul className="space-y-3">
            {bookings.map((booking) => (
              <li key={booking.id} className="space-y-3 rounded-lg border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">
                      {booking.tenant} · {booking.property} · Unit {booking.unit}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {booking.scheduledDate}
                      {booking.recurringWeekly ? " · repeats weekly" : " · one-time"}
                    </p>
                  </div>
                  <span className="inline-flex min-h-8 items-center rounded-full bg-secondary px-3 text-xs font-bold">
                    {booking.status}
                  </span>
                </div>
                <p className="text-sm">Tasks: {booking.tasks}</p>
                <p className="text-sm font-semibold">
                  Agreed rate: {formatUGX(booking.agreedRatePerDay)} per day · no payment in app
                </p>
                {canRevealHouseHelpPhone(booking) && (
                  <p className="text-sm">Tenant phone: {booking.tenantPhone}</p>
                )}
                {booking.entryApproval === "pending" && (
                  <p className="rounded-md bg-warning-soft p-2 text-sm text-warning-ink">
                    Compound approval is pending. Do not enter until approved.
                  </p>
                )}
                {booking.entryApproval === "denied" && (
                  <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">
                    Compound entry was not approved.
                  </p>
                )}
                {booking.status === "Confirmed" && (
                  <p className="rounded-md bg-primary-soft p-2 text-sm text-primary-deep">
                    Reminder for you and the tenant: {booking.scheduledDate} · {booking.tasks}
                  </p>
                )}
                <ol className="space-y-1 text-xs text-muted-foreground">
                  {booking.timeline.map((event, index) => (
                    <li key={`${booking.id}-event-${index}`}>
                      {event.status} · {event.actor} ·{" "}
                      {new Date(event.createdAt).toLocaleString("en-UG")}
                    </li>
                  ))}
                </ol>
                <div className="flex flex-wrap gap-2">
                  {booking.status === "Requested" && (
                    <>
                      <Button
                        className="min-h-11"
                        onClick={() => onBookingAction(booking, "Accepted")}
                      >
                        Accept
                      </Button>
                      <Button
                        variant="outline"
                        className="min-h-11"
                        onClick={() => onBookingAction(booking, "Declined")}
                      >
                        Decline
                      </Button>
                    </>
                  )}
                  {booking.status === "Confirmed" && (
                    <Button
                      className="min-h-11"
                      onClick={() => onBookingAction(booking, "Completed")}
                    >
                      Mark complete
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="surface space-y-3 p-4 sm:p-5" aria-labelledby="provider-reviews-title">
        <h2 id="provider-reviews-title" className="flex items-center gap-2 font-bold">
          <BadgeCheck size={18} aria-hidden /> Tenant reviews
        </h2>
        {reviews.length === 0 ? (
          <p className="text-sm text-muted-foreground">No reviews yet.</p>
        ) : (
          <ul className="space-y-3">
            {reviews.map((review) => (
              <li key={review.id} className="space-y-2 rounded-lg border p-3">
                <p className="font-semibold">
                  {review.rating}/5 · {review.tenant}
                </p>
                <p className="text-sm">{review.comment || "No written comment."}</p>
                {review.providerReply && (
                  <p className="rounded-md bg-secondary p-2 text-sm">
                    Your reply: {review.providerReply}
                  </p>
                )}
                {!review.providerReply && (
                  <form
                    className="flex flex-col gap-2 sm:flex-row"
                    onSubmit={(event) => {
                      event.preventDefault();
                      onReply(review, replyDrafts[review.id] ?? "");
                    }}
                  >
                    <Input
                      className="min-h-11"
                      aria-label={`Reply to ${review.tenant}'s review`}
                      value={replyDrafts[review.id] ?? ""}
                      onChange={(event) =>
                        setReplyDrafts((current) => ({
                          ...current,
                          [review.id]: event.target.value,
                        }))
                      }
                      maxLength={500}
                      required
                    />
                    <Button className="min-h-11">Reply</Button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
        Verification labels are added only after Propatiz admin review. Do not share national ID
        numbers in your public profile.
      </p>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}
