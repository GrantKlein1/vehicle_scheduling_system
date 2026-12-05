import { createRouter, createWebHistory } from "vue-router";
import Home from "./views/Home.vue";
import Login from "./views/Login.vue";
import Vehicles from "./views/Vehicles.vue";
import Admin from "./views/Admin.vue";
import Drivers from "./views/Drivers.vue";
import Destinations from "./views/Destinations.vue";
import Areas from "./views/Areas.vue";
import Reservations from "./views/Reservations.vue";
import Utils from "./config/utils.js";
import { isAnyAdmin, isSystemAdmin, ROLES } from "./config/roles.js";

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: "/",
      name: "home",
      component: Home,
    },
    {
      path: "/login",
      name: "login",
      component: Login,
    },
    {
      path: "/vehicle",
      name: "vehicles",
      component: Vehicles,
    },
    {
      path: "/admin",
      name: "admin",
      component: Admin,
    },
    {
      path: "/driver",
      name: "drivers",
      component: Drivers,
    },
    {
      path: "/destination",
      name: "destinations",
      component: Destinations,
    },
    {
      path: "/area",
      name: "areas",
      component: Areas,
    },
    {
      path: "/reservations",
      name: "reservations",
      component: Reservations,
    },
    {
      path: "/:pathMatch(.*)*",
      redirect: { name: "home" },
    },
  ],
});

router.beforeEach((to) => {
  const user = Utils.getStore("user");
  const signedIn = Boolean(user?.token);

  if (to.name === "vehicles") {
    if (!signedIn) {
      return { name: "login" };
    }
    if (!isAnyAdmin(user) && user.role !== ROLES.MAINTENANCE) {
      return { name: "home" };
    }
  }

  if (to.name === "drivers") {
    if (!signedIn) {
      return { name: "login" };
    }
    if (!isAnyAdmin(user) && user.role !== ROLES.MAINTENANCE) {
      return { name: "home" };
    }
  }

  if (to.name === "destinations") {
    if (!signedIn) {
      return { name: "login" };
    }
  }

  if (to.name === "areas") {
    if (!signedIn) {
      return { name: "login" };
    }
    if (!isSystemAdmin(user)) {
      return { name: "home" };
    }
  }

  if (to.name === "reservations") {
    if (!signedIn) {
      return { name: "login" };
    }
    if (user.role === ROLES.MAINTENANCE) {
      return { name: "home" };
    }
  }
  if (to.name === "admin") {
    if (!signedIn) {
      return { name: "login" };
    }
    if (!isSystemAdmin(user)) {
      return { name: "home" };
    }
  }

  if (to.name === "home" && !signedIn) {
    return { name: "login" };
  }

  if (to.name === "login" && signedIn) {
    return { name: "home" };
  }

  return true;
});

export default router;
