import { createRouter, createWebHistory } from "vue-router";
import Home from "./views/Home.vue";
import Login from "./views/Login.vue";
import Vehicles from "./views/Vehicles.vue";
import Management from "./views/Management.vue";
import Drivers from "./views/Drivers.vue";
import Destinations from "./views/Destinations.vue";
import Areas from "./views/Areas.vue";
import Users from "./views/Users.vue";
import Reservations from "./views/Reservations.vue";
import Utils from "./config/utils.js";
import { homeRouteForUser, isAnyAdmin, isSystemAdmin, ROLES } from "./config/roles.js";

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
      path: "/management",
      name: "management",
      component: Management,
    },
    {
      path: "/admin",
      redirect: { name: "management" },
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
      path: "/users",
      name: "users",
      component: Users,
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
  const homeRoute = homeRouteForUser(user);

  if (to.name === "vehicles") {
    if (!signedIn) {
      return { name: "login" };
    }
    if (!isAnyAdmin(user) && user.role !== ROLES.MAINTENANCE) {
      return homeRoute;
    }
  }

  if (to.name === "drivers") {
    if (!signedIn) {
      return { name: "login" };
    }
    if (!isAnyAdmin(user) && user.role !== ROLES.MAINTENANCE) {
      return homeRoute;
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
      return homeRoute;
    }
  }

  if (to.name === "users") {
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
      return homeRoute;
    }
  }
  if (to.name === "management") {
    if (!signedIn) {
      return { name: "login" };
    }
    if (!isAnyAdmin(user) && user.role !== ROLES.MAINTENANCE) {
      return homeRoute;
    }
  }

  if (to.name === "home") {
    return homeRoute;
  }

  if (to.name === "login" && signedIn) {
    return homeRoute;
  }

  return true;
});

export default router;
