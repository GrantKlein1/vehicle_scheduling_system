/**
 * Feature 10 — User Management
 * Spec: features/feature-10-user-management.md
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { clearCurrentUser, setCurrentUser } from "../src/config/session.js";
import Users from "../src/views/Users.vue";
import * as userServices from "../src/services/userServices.js";
import { vuetify } from "./testUtils.js";

vi.mock("../src/services/userServices.js", () => ({
  listUsers: vi.fn(),
  listAssignableAreas: vi.fn(),
  updateUser: vi.fn(),
  deleteUser: vi.fn(),
}));

const sampleUsers = [
  {
    id: 1,
    fName: "Ada",
    lName: "Admin",
    email: "admin@eagles.oc.edu",
    role: "system_admin",
    areaId: null,
    areaName: null,
  },
  {
    id: 2,
    fName: "Jane",
    lName: "Doe",
    email: "jdoe@eagles.oc.edu",
    role: "requestor",
    areaId: null,
    areaName: null,
  },
];

const sampleAreas = [
  { id: 5, name: "Athletics" },
  { id: 6, name: "Biology" },
];

describe("Feature 10 — User Management", () => {
  let mounted = [];

  afterEach(() => {
    for (const wrapper of mounted) {
      wrapper.unmount();
    }
    mounted = [];
    document.body.innerHTML = "";
  });

  beforeEach(() => {
    localStorage.clear();
    clearCurrentUser();
    setCurrentUser({
      userId: 1,
      fName: "Ada",
      lName: "Admin",
      email: "admin@eagles.oc.edu",
      role: "system_admin",
      token: "session-token",
    });
    vi.clearAllMocks();
    userServices.listUsers.mockResolvedValue({ data: sampleUsers });
    userServices.listAssignableAreas.mockResolvedValue({ data: sampleAreas });
    userServices.deleteUser.mockResolvedValue({
      data: { message: "User was deleted successfully." },
    });
    userServices.updateUser.mockResolvedValue({
      data: {
        message: "User was updated successfully.",
        user: {
          ...sampleUsers[1],
          role: "area_admin",
          areaId: 5,
          areaName: "Athletics",
        },
      },
    });
  });

  async function mountView() {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: "/users", name: "users", component: Users },
        { path: "/", name: "home", component: { template: "<div>Home</div>" } },
      ],
    });
    await router.push("/users");
    await router.isReady();
    const wrapper = mount(Users, {
      global: { plugins: [vuetify, router] },
      attachTo: document.body,
    });
    await flushPromises();
    mounted.push(wrapper);
    return { wrapper, router };
  }

  describe("US-10.1 — View system users", () => {
  it("Lists signed-in accounts with role and area", async () => {
    const { wrapper } = await mountView();

    expect(wrapper.text()).toContain("Ada Admin");
    expect(wrapper.text()).toContain("Jane Doe");
    expect(wrapper.text()).toContain("jdoe@eagles.oc.edu");
    expect(wrapper.text()).toContain("Requestor");
  });

  it("Search filters the user list", async () => {
    const { wrapper } = await mountView();
    const searchInput = wrapper.find("input[placeholder='Search users']");
    await searchInput.setValue("jane");

    const names = wrapper.findAll(".v-list-item-title").map((item) => item.text());
    expect(names).toEqual(["Jane Doe"]);
  });

  it("Empty catalog displays empty state", async () => {
    userServices.listUsers.mockResolvedValue({ data: [] });
    const { wrapper } = await mountView();

    expect(wrapper.text()).toContain("No users yet.");
  });
  });

  describe("US-10.2 — Change a user's role and area", () => {
  it("Saving an area admin assignment updates the user", async () => {
    const { wrapper } = await mountView();
    const jane = wrapper.findAll(".v-list-item").find((item) => item.text().includes("Jane Doe"));
    await jane.trigger("click");
    await wrapper.find("[aria-label='Edit user']").trigger("click");

    wrapper.vm.form.role = "area_admin";
    wrapper.vm.form.areaId = 5;
    await wrapper.vm.saveUser();
    await flushPromises();

    expect(userServices.updateUser).toHaveBeenCalledWith(2, {
      role: "area_admin",
      areaId: 5,
    });
    expect(document.body.textContent).toContain("User was updated successfully.");
  });

  it("Area admin without an area does not call the API", async () => {
    const { wrapper } = await mountView();
    await wrapper.find("[aria-label='Edit user']").trigger("click");

    wrapper.vm.form.role = "area_admin";
    wrapper.vm.form.areaId = null;
    await wrapper.vm.saveUser();

    expect(userServices.updateUser).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("An area admin must be assigned to an area.");
  });

  it("Cancel leaves the user unchanged", async () => {
    const { wrapper } = await mountView();
    await wrapper.find("[aria-label='Edit user']").trigger("click");
    wrapper.vm.form.role = "maintenance";
    await wrapper.vm.$nextTick();
    const cancel = [...document.querySelectorAll("button")].find(
      (node) => node.textContent.trim() === "Cancel"
    );
    cancel.click();
    await flushPromises();

    expect(userServices.updateUser).not.toHaveBeenCalled();
    expect(wrapper.vm.editDialog).toBe(false);
  });
  });

  describe("US-10.6 — Area admins view and edit users", () => {
  it("Delete user is hidden for an area admin", async () => {
    setCurrentUser({
      userId: 9,
      fName: "Casey",
      lName: "Coach",
      email: "coach@eagles.oc.edu",
      role: "area_admin",
      areaId: 5,
      areaName: "Athletics",
      token: "session-token",
    });
    const { wrapper } = await mountView();
    const jane = wrapper.findAll(".v-list-item").find((item) => item.text().includes("Jane Doe"));
    await jane.trigger("click");

    expect(wrapper.find("[aria-label='Delete user']").exists()).toBe(false);
    expect(wrapper.find("[aria-label='Edit user']").exists()).toBe(true);
  });

  it("Area admin does not see Edit user on an area admin", async () => {
    userServices.listUsers.mockResolvedValue({
      data: [
        ...sampleUsers,
        {
          id: 4,
          fName: "Riley",
          lName: "Coach",
          email: "riley@eagles.oc.edu",
          role: "area_admin",
          areaId: 5,
          areaName: "Athletics",
        },
        {
          id: 5,
          fName: "Morgan",
          lName: "Maint",
          email: "morgan@eagles.oc.edu",
          role: "maintenance",
          areaId: null,
          areaName: null,
        },
      ],
    });
    setCurrentUser({
      userId: 9,
      fName: "Casey",
      lName: "Coach",
      email: "coach@eagles.oc.edu",
      role: "area_admin",
      areaId: 5,
      areaName: "Athletics",
      token: "session-token",
    });
    const { wrapper } = await mountView();
    const riley = wrapper.findAll(".v-list-item").find((item) => item.text().includes("Riley Coach"));
    await riley.trigger("click");
    expect(wrapper.find("[aria-label='Edit user']").exists()).toBe(false);

    const morgan = wrapper.findAll(".v-list-item").find((item) => item.text().includes("Morgan Maint"));
    await morgan.trigger("click");
    expect(wrapper.find("[aria-label='Edit user']").exists()).toBe(true);
  });

  it("Area admin does not see Edit user on a system admin", async () => {
    setCurrentUser({
      userId: 9,
      fName: "Casey",
      lName: "Coach",
      email: "coach@eagles.oc.edu",
      role: "area_admin",
      areaId: 5,
      areaName: "Athletics",
      token: "session-token",
    });
    const { wrapper } = await mountView();

    expect(wrapper.text()).toContain("Ada Admin");
    expect(wrapper.find("[aria-label='Edit user']").exists()).toBe(false);
    expect(wrapper.find("[aria-label='Delete user']").exists()).toBe(false);
  });

  it("Area admin role list omits System Admin", async () => {
    setCurrentUser({
      userId: 9,
      fName: "Casey",
      lName: "Coach",
      email: "coach@eagles.oc.edu",
      role: "area_admin",
      areaId: 5,
      areaName: "Athletics",
      token: "session-token",
    });
    const { wrapper } = await mountView();
    const jane = wrapper.findAll(".v-list-item").find((item) => item.text().includes("Jane Doe"));
    await jane.trigger("click");
    await wrapper.find("[aria-label='Edit user']").trigger("click");

    expect(wrapper.vm.roleOptions.map((option) => option.value)).not.toContain("system_admin");
    expect(wrapper.vm.roleOptions.map((option) => option.title)).toEqual([
      "Requestor",
      "Area Admin",
      "Maintenance",
    ]);
  });
  });

  describe("US-10.7 — Delete a user", () => {
  it("System admin deletes a user from the users page", async () => {
    const { wrapper } = await mountView();
    const jane = wrapper.findAll(".v-list-item").find((item) => item.text().includes("Jane Doe"));
    await jane.trigger("click");
    await wrapper.find("[aria-label='Delete user']").trigger("click");

    expect(document.body.textContent).toContain("Delete Jane Doe?");
    const confirm = [...document.querySelectorAll("button")].find(
      (node) => node.textContent.trim() === "Delete"
    );
    confirm.click();
    await flushPromises();

    expect(userServices.deleteUser).toHaveBeenCalledWith(2);
    expect(document.body.textContent).toContain("User was deleted successfully.");
  });
  });
});
