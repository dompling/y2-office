// Client bundle for the space.
//
// Bundling is owned by the SDK so every space produces an identical
// production-mode React bundle. See @hatch/space-sdk/build for the
// canonical Bun.build() configuration (entrypoint, outdir, NODE_ENV
// define, asset naming, tailwind plugin).

import { buildClient } from "@hatch/space-sdk/build";
import { generateBuildIdentity } from "../scripts/generate-build-identity.mjs";
import { generateCompiledDelivery } from "../scripts/generate-compiled-delivery.mjs";

generateCompiledDelivery();
generateBuildIdentity();
await buildClient();
