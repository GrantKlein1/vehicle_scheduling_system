import { mount } from "@vue/test-utils";
import { createVuetify } from "vuetify";
import * as components from "vuetify/components";
import * as directives from "vuetify/directives";
import { createMemoryHistory, createRouter } from "vue-router";

export const vuetify = createVuetify({ components, directives });

export async function createTestRouter(initialPath = "/") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", name: "home", component: { template: "<div>Home</div>" } },
      { path: "/login", name: "login", component: { template: "<div>Login</div>" } },
      { path: "/vehicle", name: "vehicles", component: { template: "<div>Vehicles</div>" } },
      { path: "/management", name: "management", component: { template: "<div>Management</div>" } },
      { path: "/admin", redirect: { name: "management" } },
      { path: "/driver", name: "drivers", component: { template: "<div>Drivers</div>" } },
      {
        path: "/destination",
        name: "destinations",
        component: { template: "<div>Destinations</div>" },
      },
      {
        path: "/area",
        name: "areas",
        component: { template: "<div>Areas</div>" },
      },
      {
        path: "/users",
        name: "users",
        component: { template: "<div>Users</div>" },
      },
      {
        path: "/reservations",
        name: "reservations",
        component: { template: "<div>Reservations</div>" },
      },
    ],
  });

  await router.push(initialPath);
  await router.isReady();

  return router;
}

export async function mountWithPlugins(component, options = {}) {
  const { router: providedRouter, global, ...rest } = options;
  const router = providedRouter ?? (await createTestRouter());

  const wrapper = mount(component, {
    ...rest,
    global: {
      plugins: [vuetify, router],
      ...global,
    },
  });

  return { wrapper, router };
}
