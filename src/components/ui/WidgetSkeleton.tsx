export function MastheadSkeleton() {
  return (
    <div className="lg:col-span-7 flex flex-col gap-gutter-md">
      <div className="flex items-center gap-gutter-md">
        <div className="mb-skeleton h-3 w-28 rounded-sm" />
        <div className="mb-skeleton h-3 w-36 rounded-sm" />
      </div>
      <div className="flex flex-col gap-gutter-sm">
        <div className="mb-skeleton h-3 w-40 rounded-sm" />
        <div className="mb-skeleton h-10 w-full rounded-sm" />
        <div className="mb-skeleton h-10 w-4/5 rounded-sm" />
        <div className="mb-skeleton h-4 w-full rounded-sm mt-1" />
        <div className="mb-skeleton h-4 w-3/4 rounded-sm" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md pt-gutter-md border-t border-outline-variant/80">
        {[0, 1].map((i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <div className="mb-skeleton h-3 w-24 rounded-sm" />
            <div className="mb-skeleton h-5 w-full rounded-sm" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function WeatherSkeleton() {
  return (
    <div className="bg-surface-container-low/90 border border-outline-variant rounded p-gutter-lg flex flex-col gap-gutter-md">
      <div className="flex justify-between pb-gutter-sm border-b border-outline-variant">
        <div className="mb-skeleton h-3 w-28 rounded-sm" />
        <div className="mb-skeleton h-3 w-20 rounded-sm" />
      </div>
      <div className="flex items-center gap-gutter-md">
        <div className="mb-skeleton h-16 w-16 rounded shrink-0" />
        <div className="flex flex-col gap-2">
          <div className="mb-skeleton h-10 w-24 rounded-sm" />
          <div className="mb-skeleton h-3 w-40 rounded-sm" />
        </div>
      </div>
      <div className="mb-skeleton h-10 w-full rounded-sm" />
      <div className="grid grid-cols-4 gap-gutter-sm pt-gutter-sm border-t border-outline-variant">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="mb-skeleton h-9 w-full rounded-sm" />
        ))}
      </div>
    </div>
  );
}

export function CardModuleSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="h-full bg-surface-container-low border border-outline-variant rounded p-gutter-lg flex flex-col gap-gutter-md">
      <div className="flex justify-between pb-gutter-sm border-b border-outline-variant">
        <div className="mb-skeleton h-6 w-32 rounded-sm" />
        <div className="mb-skeleton h-3 w-20 rounded-sm" />
      </div>
      <div className="flex flex-col gap-gutter-md flex-1">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <div className="mb-skeleton h-4 w-4/5 rounded-sm" />
            <div className="mb-skeleton h-3 w-1/3 rounded-sm" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function MarketsSkeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="bg-surface-container-low/90 border border-outline-variant rounded p-gutter-md flex flex-col gap-gutter-sm"
        >
          <div className="flex justify-between">
            <div className="mb-skeleton h-3 w-20 rounded-sm" />
            <div className="mb-skeleton h-3 w-12 rounded-sm" />
          </div>
          <div className="flex justify-between items-end">
            <div className="flex flex-col gap-1">
              <div className="mb-skeleton h-5 w-20 rounded-sm" />
              <div className="mb-skeleton h-3 w-16 rounded-sm" />
            </div>
            <div className="mb-skeleton h-7 w-20 rounded-sm" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function NewsSkeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-gutter-lg">
      {[0, 1, 2, 3].map((col) => (
        <div key={col} className="flex flex-col gap-gutter-md">
          <div className="pb-gutter-xs border-b border-outline-variant flex justify-between">
            <div className="mb-skeleton h-3 w-16 rounded-sm" />
            <div className="mb-skeleton h-3 w-14 rounded-sm" />
          </div>
          {[0, 1].map((card) => (
            <div
              key={card}
              className="bg-surface-container-low border border-outline-variant rounded p-gutter-md flex flex-col gap-gutter-sm"
            >
              <div className="mb-skeleton h-3 w-1/2 rounded-sm" />
              <div className="mb-skeleton h-12 w-full rounded-sm" />
              <div className="mb-skeleton h-8 w-full rounded-sm" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function ElectricitySkeleton() {
  return (
    <div className="bg-surface-container-low/90 border border-outline-variant rounded p-gutter-lg flex flex-col gap-gutter-lg">
      <div className="flex flex-col md:flex-row justify-between gap-gutter-md pb-gutter-md border-b border-outline-variant">
        <div className="flex flex-col gap-2">
          <div className="mb-skeleton h-3 w-48 rounded-sm" />
          <div className="mb-skeleton h-8 w-64 rounded-sm" />
        </div>
        <div className="flex gap-gutter-lg">
          {[0, 1, 2].map((i) => (
            <div key={i} className="mb-skeleton h-9 w-24 rounded-sm" />
          ))}
        </div>
      </div>
      <div className="mb-skeleton h-60 w-full rounded-sm" />
    </div>
  );
}
