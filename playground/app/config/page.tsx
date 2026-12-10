"use client";

import {
  HedgehogCustomization,
  HedgehogModeRendererContent,
} from "@posthog/hedgehog-mode";
import {
  HedgehogActorOptions,
  getRandomAccessoryCombo,
  HedgehogActorColorOptions,
} from "@posthog/hedgehog-mode/config";
import { sample } from "lodash";
import { useState } from "react";
import { trackCustomized } from "../../analytics";

export default function StaticRendering() {
  const [config, setConfig] = useState<HedgehogActorOptions>({
    id: "hedgehog-1",
    accessories: getRandomAccessoryCombo(),
    color: sample(HedgehogActorColorOptions),
    skin: sample(["default", "spiderhog", "robohog"]),
  });

  return (
    <div className="flex flex-col gap-2 justify-start p-4">
      <div className="flex flex-wrap gap-2 border border-gray-200 rounded-md p-3 bg-white max-w-screen-lg">
        <HedgehogModeRendererContent id="hedgehog-mode">
          <HedgehogCustomization
            config={config}
            setConfig={(config) => {
              setConfig(config);
              trackCustomized(config, "config page");
            }}
            assetsUrl="/assets"
          />
        </HedgehogModeRendererContent>
      </div>
    </div>
  );
}
