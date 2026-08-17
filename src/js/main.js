// أي ملف تاني محتاج القيم دي بيجيبها من هنا بدل ما يكررها
const CONFIG = {
  API_BASE_URL: "https://nutriplan-api.vercel.app/api",
  USDA_API_KEY: "X6wghigyg71yeLSbTHJp9MhS5FPJY2PZX7sDRSlF",
  // nested object
  DAILY_GOALS: {
    calories: 2000,
    protein: 50,
    carbs: 250,
    fat: 65,
    fiber: 25,
    sugar: 50,
  },
};
// ApiService -- Backend (GET/POST)
class ApiService {
  static async get(path, params = {}, needsKey = false) {
    const url = new URL(CONFIG.API_BASE_URL + path);
    // بنضيف بس الـ params اللي ليها قيمة فعلية (مش فاضية) للرابط
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, value);
      }
    });

    const headers = {};
    if (needsKey) headers["x-api-key"] = CONFIG.USDA_API_KEY;

    const response = await fetch(url.toString(), { headers });
    // لو الرد ماتمش نطلع error برسالة واضحة قد الإمكان
    if (!response.ok) {
      const errorBody = await response.json().catch(() => ({}));
      throw new Error(
        errorBody.message || errorBody.error || `API Error ${response.status}`,
      );
    }

    return response.json();
  }

  static async post(path, body = {}, needsKey = true) {
    const headers = { "Content-Type": "application/json" };

    if (needsKey) {
      headers["x-api-key"] = CONFIG.USDA_API_KEY;
    }

    const response = await fetch(CONFIG.API_BASE_URL + path, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorBody = await response.json().catch(() => ({}));

      console.error("API Error:", {
        status: response.status,
        body: errorBody,
      });

      const errorMessage =
        typeof errorBody.message === "string"
          ? errorBody.message
          : typeof errorBody.error === "string"
            ? errorBody.error
            : JSON.stringify(errorBody);

      throw new Error(errorMessage || `API Error ${response.status}`);
    }

    return response.json();
  }
}
// MealsService- كل الطلبات المتعلقة بالوجبات
class MealsService {
  static search(q) {
    return ApiService.get("/meals/search", { q });
  }

  static filter({
    category = "",
    area = "",
    ingredient = "",
    limit = 25,
  } = {}) {
    return ApiService.get("/meals/filter", {
      category,
      area,
      ingredient,
      limit,
    });
  }

  static getById(id) {
    return ApiService.get(`/meals/${id}`);
  }

  static random(count = 25) {
    return ApiService.get("/meals/random", { count });
  }

  static categories() {
    return ApiService.get("/meals/categories");
  }

  static areas() {
    return ApiService.get("/meals/areas");
  }
}
// NutritionService -(محتاج USDA key)
class NutritionService {
  static analyze(recipeName, ingredients) {
    return ApiService.post(
      "/nutrition/analyze",
      { recipeName, ingredients },
      true,
    );
  }
}
//  ProductsService - كل الطلبات المتعلقة بالمنتجات
class ProductsService {
  static categories() {
    return ApiService.get("/products/categories");
  }

  static byCategory(category, page = 1, limit = 20) {
    return ApiService.get(
      `/products/category/${encodeURIComponent(category)}`,
      { page, limit },
    );
  }

  static search(q) {
    return ApiService.get("/products/search", { q });
  }

  static byBarcode(code) {
    return ApiService.get(
      `/products/barcode/${encodeURIComponent(code)}`,
      {},
      true,
    );
  }
}
// FoodLogEntry + FoodLogService- تخزين واسترجاع سجل الأكل اليومي
const STORAGE_KEY = "nutriplan_food_log";

class FoodLogEntry {
  constructor({ id, type, name, image, calories, protein, carbs, fat, date }) {
    this.id = id || crypto.randomUUID();
    this.type = type;
    this.name = name;
    this.image = image || "";
    this.calories = Number(calories) || 0;
    this.protein = Number(protein) || 0;
    this.carbs = Number(carbs) || 0;
    this.fat = Number(fat) || 0;
    this.date = date || FoodLogEntry.todayKey();
    this.loggedAt = new Date().toISOString();
  }
  // بيرجع تاريخ اليوم بصيغة YYYY-MM-DD
  static todayKey(d = new Date()) {
    return d.toISOString().split("T")[0];
  }
}

class FoodLogService {
  constructor() {
    this.entries = this.#load();
  }

  #load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (err) {
      console.error("Failed to parse food log from storage", err);
      return [];
    }
  }

  #save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.entries));
  }

  addEntry(entryData) {
    const entry = new FoodLogEntry(entryData);
    this.entries.push(entry);
    this.#save();
    return entry;
  }

  removeEntry(id) {
    this.entries = this.entries.filter((e) => e.id !== id);
    this.#save();
  }

  clearDate(date = FoodLogEntry.todayKey()) {
    this.entries = this.entries.filter((e) => e.date !== date);
    this.#save();
  }

  getEntriesForDate(date = FoodLogEntry.todayKey()) {
    return this.entries.filter((e) => e.date === date);
  }
  // بتجمع كل القيم الغذائية بتاعة يوم معين في object واحد
  getTotalsForDate(date = FoodLogEntry.todayKey()) {
    return this.getEntriesForDate(date).reduce(
      (totals, entry) => {
        totals.calories += entry.calories;
        totals.protein += entry.protein;
        totals.carbs += entry.carbs;
        totals.fat += entry.fat;
        return totals;
      },
      { calories: 0, protein: 0, carbs: 0, fat: 0 },
    );
  }

  getWeeklyTotals() {
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = FoodLogEntry.todayKey(d);
      days.push({
        date: key,
        label: d.toLocaleDateString("en-US", { weekday: "short" }),
        ...this.getTotalsForDate(key),
      });
    }
    return days;
  }
}

const ALL_SECTION_IDS = [
  "search-filters-section",
  "meal-categories-section",
  "all-recipes-section",
  "meal-details",
  "products-section",
  "foodlog-section",
];
// بتظهر بس ال المطلوبه وتخفي الباقي sections
function showOnly(idsToShow) {
  ALL_SECTION_IDS.forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.style.display = idsToShow.includes(id) ? "" : "none";
  });
  window.scrollTo({ top: 0, behavior: "instant" });
}

function roundNum(value) {
  return Math.round(Number(value) || 0);
}

function percentOf(value, goal) {
  if (!goal) return 0;
  const pct = (Number(value) / goal) * 100;
  return Math.min(100, Math.max(0, Math.round(pct)));
}
// Router بيربط URL بالصفحة اللي المفروض تظهر
class Router {
  constructor(routes, defaultRoute = "meals") {
    this.routes = routes;
    this.defaultRoute = defaultRoute;

    window.addEventListener("hashchange", () => this.#handleRoute());
  }

  init() {
    this.#handleRoute();
  }

  navigate(path) {
    window.location.hash = path;
  }

  #handleRoute() {
    const hash = window.location.hash.replace("#", "") || this.defaultRoute;
    const [routeName, param] = hash.split("/");

    const handler = this.routes[routeName];
    if (handler) {
      handler(param);
    } else {
      this.navigate(this.defaultRoute);
    }
  }
}

const HOME_SECTIONS = [
  "search-filters-section",
  "meal-categories-section",
  "all-recipes-section",
];

class MealsPage {
  constructor(router) {
    this.router = router;

    this.categoriesGrid = document.getElementById("categories-grid");
    this.recipesGrid = document.getElementById("recipes-grid");
    this.recipesCount = document.getElementById("recipes-count");
    this.searchInput = document.getElementById("search-input");
    this.areaFiltersContainer = document.querySelector(
      "#search-filters-section .flex.items-center.gap-3.overflow-x-auto",
    );

    this.selectedCategory = "";
    this.selectedArea = "";
    this.dataLoaded = false;
    this.searchDebounceTimer = null;

    this.#bindEvents();
  }
  //بتنادى كل مرة الصفحة دي تفتح
  async render() {
    showOnly(HOME_SECTIONS);

    if (!this.dataLoaded) {
      await Promise.all([this.#loadCategories(), this.#loadAreas()]);
      this.dataLoaded = true;
    }

    await this.#loadMeals();
  }

  #bindEvents() {
    this.searchInput.addEventListener("input", () => {
      clearTimeout(this.searchDebounceTimer);
      this.searchDebounceTimer = setTimeout(() => this.#loadMeals(), 400);
    });

    this.recipesGrid.addEventListener("click", (e) => {
      const card = e.target.closest(".recipe-card");
      if (card) this.router.navigate(`meal/${card.dataset.mealId}`);
    });
  }

  async #loadCategories() {
    try {
      const data = await MealsService.categories();
      const categories = data.results || [];

      this.categoriesGrid.innerHTML = "";
      categories.slice(0, 12).forEach((cat) => {
        this.categoriesGrid.appendChild(this.#buildCategoryCard(cat));
      });
    } catch (err) {
      console.error("Failed to load categories:", err);
    }
  }

  #buildCategoryCard(cat) {
    const card = document.createElement("div");
    card.className =
      "category-card bg-gradient-to-br from-emerald-50 to-teal-50 rounded-xl p-3 border border-emerald-200 hover:border-emerald-400 hover:shadow-md cursor-pointer transition-all group";
    card.dataset.category = cat.name;
    card.innerHTML = `
      <div class="flex items-center gap-2.5">
        <div class="w-9 h-9 rounded-lg overflow-hidden shrink-0 group-hover:scale-110 transition-transform shadow-sm">
          <img src="${cat.thumbnail}" alt="${cat.name}" class="w-full h-full object-cover" />
        </div>
        <div>
          <h3 class="text-sm font-bold text-gray-900">${cat.name}</h3>
        </div>
      </div>`;

    card.addEventListener("click", () => {
      this.selectedCategory =
        this.selectedCategory === cat.name ? "" : cat.name;
      this.#highlightSelected(
        this.categoriesGrid,
        ".category-card",
        this.selectedCategory,
      );
      this.#loadMeals();
    });

    return card;
  }

  async #loadAreas() {
    try {
      const data = await MealsService.areas();
      const areas = data.results || [];

      this.areaFiltersContainer.innerHTML = "";
      this.areaFiltersContainer.appendChild(
        this.#buildAreaChip("All Recipes", ""),
      );
      areas.forEach((area) => {
        this.areaFiltersContainer.appendChild(
          this.#buildAreaChip(area.name, area.name),
        );
      });
    } catch (err) {
      console.error("Failed to load areas:", err);
    }
  }

  #buildAreaChip(label, value) {
    const btn = document.createElement("button");
    btn.dataset.area = value;
    btn.textContent = label;
    btn.className =
      value === ""
        ? "area-chip px-4 py-2 bg-emerald-600 text-white rounded-full font-medium text-sm whitespace-nowrap hover:bg-emerald-700 transition-all"
        : "area-chip px-4 py-2 bg-gray-100 text-gray-700 rounded-full font-medium text-sm whitespace-nowrap hover:bg-gray-200 transition-all";

    btn.addEventListener("click", () => {
      this.selectedArea = value;
      this.#highlightAreaChips();
      this.#loadMeals();
    });

    return btn;
  }

  #highlightAreaChips() {
    this.areaFiltersContainer.querySelectorAll(".area-chip").forEach((chip) => {
      const isActive = chip.dataset.area === this.selectedArea;
      chip.classList.toggle("bg-emerald-600", isActive);
      chip.classList.toggle("text-white", isActive);
      chip.classList.toggle("bg-gray-100", !isActive);
      chip.classList.toggle("text-gray-700", !isActive);
    });
  }

  #highlightSelected(container, selector, selectedValue) {
    container.querySelectorAll(selector).forEach((el) => {
      const isActive = el.dataset.category === selectedValue;
      el.classList.toggle("border-emerald-500", isActive);
      el.classList.toggle("ring-2", isActive);
      el.classList.toggle("ring-emerald-300", isActive);
    });
  }

  async #loadMeals() {
    const query = this.searchInput.value.trim();

    this.recipesGrid.innerHTML = `<p class="col-span-4 text-center text-gray-400 py-10">Loading...</p>`;

    try {
      let data;
      if (query) {
        data = await MealsService.search(query);
      } else if (this.selectedCategory || this.selectedArea) {
        data = await MealsService.filter({
          category: this.selectedCategory,
          area: this.selectedArea,
        });
      } else {
        data = await MealsService.random(25);
      }
      this.#renderMeals(data.results || []);
    } catch (err) {
      console.error("Failed to load meals:", err);
      this.recipesGrid.innerHTML = `<p class="col-span-4 text-center text-red-400 py-10">حصل خطأ في تحميل الوجبات، حاول تاني.</p>`;
    }
  }
  // عرض قائمة الوجبات النهائية على الشاشة
  #renderMeals(meals) {
    this.recipesCount.textContent = `Showing ${meals.length} recipes`;

    if (meals.length === 0) {
      this.recipesGrid.innerHTML = `<p class="col-span-4 text-center text-gray-400 py-10">مفيش نتائج مطابقة.</p>`;
      return;
    }

    this.recipesGrid.innerHTML = meals
      .map((meal) => this.#mealCardHTML(meal))
      .join("");
  }
  // HTML-- بتاع كارت وجبة واحد
  #mealCardHTML(meal) {
    return `
      <div class="recipe-card bg-white rounded-xl overflow-hidden shadow-sm hover:shadow-lg transition-all cursor-pointer group" data-meal-id="${meal.id}">
        <div class="relative h-48 overflow-hidden">
          <img class="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
               src="${meal.thumbnail}" alt="${meal.name}" loading="lazy" />
          <div class="absolute bottom-3 left-3 flex gap-2">
            <span class="px-2 py-1 bg-white/90 backdrop-blur-sm text-xs font-semibold rounded-full text-gray-700">${meal.category || ""}</span>
            <span class="px-2 py-1 bg-emerald-500 text-xs font-semibold rounded-full text-white">${meal.area || ""}</span>
          </div>
        </div>
        <div class="p-4">
          <h3 class="text-base font-bold text-gray-900 mb-1 group-hover:text-emerald-600 transition-colors line-clamp-1">${meal.name}</h3>
          <p class="text-xs text-gray-600 mb-3 line-clamp-2">Delicious recipe to try!</p>
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold text-gray-900"><i class="fa-solid fa-utensils text-emerald-600 mr-1"></i>${meal.category || ""}</span>
            <span class="font-semibold text-gray-500"><i class="fa-solid fa-globe text-blue-500 mr-1"></i>${meal.area || ""}</span>
          </div>
        </div>
      </div>`;
  }
}

const DETAILS_SECTIONS = ["meal-details"];

class MealDetailsPage {
  constructor(router, foodLogService, onMealLogged) {
    this.router = router;
    this.foodLogService = foodLogService;
    this.onMealLogged = onMealLogged;

    this.section = document.getElementById("meal-details");
    this.backBtn = document.getElementById("back-to-meals-btn");
    this.logBtn = document.getElementById("log-meal-btn");

    this.currentMeal = null;
    this.currentNutrition = null;

    this.backBtn.addEventListener("click", () => this.router.navigate("meals"));
    this.logBtn.addEventListener("click", () => this.#handleLogMeal());
  }
  //بتاخدid الوجبة من ال URL
  async render(mealId) {
    if (!mealId) {
      this.router.navigate("meals");
      return;
    }

    showOnly(DETAILS_SECTIONS);
    this.#setLoadingState();

    try {
      const data = await MealsService.getById(mealId);
      this.currentMeal = data.result || data;
      this.#renderMealInfo(this.currentMeal);
      await this.#loadAndRenderNutrition(this.currentMeal);
    } catch (err) {
      console.error("Failed to load meal details:", err);
    }
  }

  #setLoadingState() {
    document.getElementById("meal-title").textContent = "Loading...";
    document.getElementById("ingredients-list").innerHTML = "";
    document.getElementById("instructions-list").innerHTML = "";
  }

  #renderMealInfo(meal) {
    document.getElementById("meal-hero-image").src = meal.thumbnail;
    document.getElementById("meal-hero-image").alt = meal.name;
    document.getElementById("meal-title").textContent = meal.name;

    document.getElementById("meal-badges").innerHTML = `
      ${meal.category ? `<span class="px-3 py-1 bg-emerald-500 text-white text-sm font-semibold rounded-full">${meal.category}</span>` : ""}
      ${meal.area ? `<span class="px-3 py-1 bg-blue-500 text-white text-sm font-semibold rounded-full">${meal.area}</span>` : ""}
    `;

    this.logBtn.dataset.mealId = meal.id;

    // Ingredients
    const ingredientsList = document.getElementById("ingredients-list");
    document.getElementById("ingredients-count").textContent =
      `${meal.ingredients.length} items`;
    ingredientsList.innerHTML = meal.ingredients
      .map(
        (ing) => `
      <div class="flex items-center gap-3 p-3 bg-gray-50 rounded-xl hover:bg-emerald-50 transition-colors">
        <input type="checkbox" class="ingredient-checkbox w-5 h-5 text-emerald-600 rounded border-gray-300" />
        <span class="text-gray-700">
          <span class="font-medium text-gray-900">${ing.measure}</span> ${ing.ingredient}
        </span>
      </div>`,
      )
      .join("");

    // Instructions
    const instructionsList = document.getElementById("instructions-list");
    instructionsList.innerHTML = meal.instructions
      .map(
        (step, index) => `
      <div class="flex gap-4 p-4 rounded-xl hover:bg-gray-50 transition-colors">
        <div class="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold shrink-0">${index + 1}</div>
        <p class="text-gray-700 leading-relaxed pt-2">${step}</p>
      </div>`,
      )
      .join("");
    // الفيديو الحقل اسمه "youtube"
    const videoSection = document.getElementById("video-section");
    if (meal.youtube) {
      videoSection.style.display = "";
      document.getElementById("video-iframe").src = this.#toEmbedUrl(
        meal.youtube,
      );
    } else {
      videoSection.style.display = "none";
    }
  }

  #toEmbedUrl(url) {
    const match = url.match(/(?:v=|youtu\.be\/)([\w-]+)/);
    return match ? `https://www.youtube.com/embed/${match[1]}` : url;
  }

  async #loadAndRenderNutrition(meal) {
    const ingredientStrings = meal.ingredients.map((ing) =>
      `${ing.measure} ${ing.ingredient}`.trim(),
    );

    try {
      const data = await NutritionService.analyze(meal.name, ingredientStrings);
      const nutrition = data.data?.perServing || data.perServing;
      const servings = data.data?.servings || 1;
      const totalCalories =
        data.data?.totals?.calories || nutrition.calories * servings;

      this.currentNutrition = nutrition;
      this.#renderNutrition(nutrition, servings, totalCalories);
    } catch (err) {
      console.error("Failed to load nutrition data:", err);
      document.getElementById("nutrition-facts-container").innerHTML = `
        <p class="text-sm text-red-500 text-center py-6">
          تعذر حساب القيم الغذائية دلوقتي (تأكد من إن الـ USDA API key اتحط صح).
        </p>`;
    }
  }

  #renderNutrition(nutrition, servings, totalCalories) {
    document.getElementById("hero-servings").textContent =
      `${servings} servings`;
    document.getElementById("hero-calories").textContent =
      `${roundNum(nutrition.calories)} cal/serving`;

    document.getElementById("nf-calories").textContent = roundNum(
      nutrition.calories,
    );
    document.getElementById("nf-calories-total").textContent =
      `Total: ${roundNum(totalCalories)} cal`;

    this.#setMacroBar("protein", nutrition.protein, CONFIG.DAILY_GOALS.protein);
    this.#setMacroBar("carbs", nutrition.carbs, CONFIG.DAILY_GOALS.carbs);
    this.#setMacroBar("fat", nutrition.fat, CONFIG.DAILY_GOALS.fat);
    this.#setMacroBar("fiber", nutrition.fiber, CONFIG.DAILY_GOALS.fiber);
    this.#setMacroBar("sugar", nutrition.sugar, CONFIG.DAILY_GOALS.sugar);

    const vitaminsSection = document.getElementById("vitamins-section");
    if (vitaminsSection) vitaminsSection.style.display = "none";
  }

  #setMacroBar(macro, value, goal) {
    const valueEl = document.getElementById(`nf-${macro}-value`);
    const barEl = document.getElementById(`nf-${macro}-bar`);
    if (valueEl) valueEl.textContent = `${roundNum(value)}g`;
    if (barEl) barEl.style.width = `${percentOf(value, goal)}%`;
  }

  #handleLogMeal() {
    if (!this.currentMeal || !this.currentNutrition) return;

    this.foodLogService.addEntry({
      type: "meal",
      name: this.currentMeal.name,
      image: this.currentMeal.thumbnail,
      calories: this.currentNutrition.calories,
      protein: this.currentNutrition.protein,
      carbs: this.currentNutrition.carbs,
      fat: this.currentNutrition.fat,
    });

    this.#showLoggedFeedback();
    if (this.onMealLogged) this.onMealLogged();
  }

  #showLoggedFeedback() {
    if (window.Swal) {
      window.Swal.fire({
        icon: "success",
        title: "Meal Logged!",
        text: `${this.currentMeal.name} اتضافت للـ Food Log بتاعك`,
        timer: 1500,
        showConfirmButton: false,
      });
    } else {
      alert("Meal logged successfully!");
    }
  }
}
// ProductsPage
const PRODUCTS_SECTIONS = ["products-section"];

class ProductsPage {
  constructor(router, foodLogService, onProductLogged) {
    this.router = router;
    this.foodLogService = foodLogService;
    this.onProductLogged = onProductLogged;

    this.searchInput = document.getElementById("product-search-input");
    this.searchBtn = document.getElementById("search-product-btn");
    this.barcodeInput = document.getElementById("barcode-input");
    this.barcodeBtn = document.getElementById("lookup-barcode-btn");
    this.categoriesContainer = document.getElementById("product-categories");
    this.gradeFilterContainer = document.querySelector(
      ".nutri-score-filter",
    )?.parentElement;
    this.productsGrid = document.getElementById("products-grid");
    this.productsCount = document.getElementById("products-count");

    this.lastProducts = [];
    this.selectedGrade = "";

    this.#bindEvents();
  }

  async render() {
    showOnly(PRODUCTS_SECTIONS);
  }

  #bindEvents() {
    this.searchBtn.addEventListener("click", () => this.#handleSearch());
    this.searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") this.#handleSearch();
    });

    this.barcodeBtn.addEventListener("click", () =>
      this.#handleBarcodeLookup(),
    );
    this.barcodeInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") this.#handleBarcodeLookup();
    });

    this.categoriesContainer.addEventListener("click", (e) => {
      const btn = e.target.closest(".product-category-btn");
      if (btn) this.#handleCategoryClick(btn.textContent.trim());
    });

    this.gradeFilterContainer?.addEventListener("click", (e) => {
      const btn = e.target.closest(".nutri-score-filter");
      if (!btn) return;
      this.selectedGrade = btn.dataset.grade || "";
      this.#highlightGradeButtons();
      this.#renderProducts(this.#applyGradeFilter(this.lastProducts));
    });

    this.productsGrid.addEventListener("click", (e) => {
      const logBtn = e.target.closest(".product-log-btn");
      if (logBtn) this.#handleLogProduct(JSON.parse(logBtn.dataset.product));
    });
  }

  async #handleSearch() {
    const query = this.searchInput.value.trim();
    if (!query) return;

    this.#setLoading();
    try {
      const data = await ProductsService.search(query);
      this.lastProducts = data.results || [];
      this.#renderProducts(this.#applyGradeFilter(this.lastProducts));
    } catch (err) {
      console.error("Product search failed:", err);
      this.#setError();
    }
  }

  async #handleBarcodeLookup() {
    const code = this.barcodeInput.value.trim();
    if (!code) return;

    this.#setLoading();
    try {
      const data = await ProductsService.byBarcode(code);
      const product = data.result || data.product || data;
      this.lastProducts = product ? [product] : [];
      this.#renderProducts(this.lastProducts);
    } catch (err) {
      console.error("Barcode lookup failed:", err);
      this.#setError("منتج مش موجود أو الباركود غلط.");
    }
  }

  async #handleCategoryClick(categoryName) {
    this.#setLoading();
    try {
      const data = await ProductsService.byCategory(categoryName);
      this.lastProducts = data.results || [];
      this.#renderProducts(this.#applyGradeFilter(this.lastProducts));
    } catch (err) {
      console.error("Failed to load category products:", err);
      this.#setError();
    }
  }

  #setLoading() {
    this.productsCount.textContent = "Searching...";
    this.productsGrid.innerHTML = `<p class="col-span-4 text-center text-gray-400 py-10">Loading...</p>`;
  }

  #setError(message = "حصل خطأ، حاول تاني.") {
    this.productsCount.textContent = "";
    this.productsGrid.innerHTML = `<p class="col-span-4 text-center text-red-400 py-10">${message}</p>`;
  }
  //  عرض قائمة المنتجات على الشاشة
  #renderProducts(products) {
    this.productsCount.textContent = `${products.length} product(s) found`;

    if (products.length === 0) {
      this.productsGrid.innerHTML = `<p class="col-span-4 text-center text-gray-400 py-10">مفيش نتائج.</p>`;
      return;
    }

    this.productsGrid.innerHTML = products
      .map((p) => this.#productCardHTML(p))
      .join("");
  }

  #applyGradeFilter(products) {
    if (!this.selectedGrade) return products;
    return products.filter(
      (p) => (p.nutritionGrade || "").toLowerCase() === this.selectedGrade,
    );
  }

  #highlightGradeButtons() {
    this.gradeFilterContainer
      ?.querySelectorAll(".nutri-score-filter")
      .forEach((btn) => {
        const isActive = (btn.dataset.grade || "") === this.selectedGrade;
        btn.classList.toggle(
          "bg-emerald-600",
          isActive && btn.dataset.grade === "",
        );
        btn.classList.toggle(
          "text-white",
          isActive && btn.dataset.grade === "",
        );
        btn.classList.toggle("ring-2", isActive && btn.dataset.grade !== "");
        btn.classList.toggle(
          "ring-offset-1",
          isActive && btn.dataset.grade !== "",
        );
      });
  }

  #productCardHTML(product) {
    const { barcode, name, nutritionGrade, nutrients = {} } = product;
    const { calories = 0, protein = 0, fat = 0, carbs = 0 } = nutrients;

    const gradeColors = {
      a: "bg-green-500",
      b: "bg-lime-500",
      c: "bg-yellow-500",
      d: "bg-orange-500",
      e: "bg-red-500",
    };
    const gradeClass =
      gradeColors[nutritionGrade?.toLowerCase()] || "bg-gray-400";

    const logPayload = JSON.stringify({
      name,
      calories,
      protein,
      carbs,
      fat,
    }).replace(/"/g, "&quot;");

    return `
      <div class="product-card bg-white rounded-xl overflow-hidden shadow-sm hover:shadow-lg transition-all group">
        <div class="relative h-24 bg-gray-100 flex items-center justify-center">
          <i class="fa-solid fa-box-open text-4xl text-gray-300"></i>
          ${nutritionGrade ? `<div class="absolute top-2 left-2 ${gradeClass} text-white text-xs font-bold px-2 py-1 rounded uppercase">Nutri-Score ${nutritionGrade}</div>` : ""}
        </div>
        <div class="p-4">
          <h3 class="font-bold text-gray-900 mb-1 line-clamp-2">${name}</h3>
          <p class="text-xs text-gray-400 mb-2">Barcode: ${barcode || "-"}</p>
          <div class="flex items-center gap-3 text-xs text-gray-500 mb-3">
            <span><i class="fa-solid fa-fire mr-1"></i>${Math.round(calories)} kcal</span>
          </div>
          <div class="grid grid-cols-3 gap-1 text-center mb-3">
            <div class="bg-emerald-50 rounded p-1.5">
              <p class="text-xs font-bold text-emerald-700">${Math.round(protein)}g</p>
              <p class="text-[10px] text-gray-500">Protein</p>
            </div>
            <div class="bg-blue-50 rounded p-1.5">
              <p class="text-xs font-bold text-blue-700">${Math.round(carbs)}g</p>
              <p class="text-[10px] text-gray-500">Carbs</p>
            </div>
            <div class="bg-purple-50 rounded p-1.5">
              <p class="text-xs font-bold text-purple-700">${Math.round(fat)}g</p>
              <p class="text-[10px] text-gray-500">Fat</p>
            </div>
          </div>
          <button class="product-log-btn w-full py-2 bg-emerald-600 text-white rounded-lg text-sm font-semibold hover:bg-emerald-700 transition-all"
                  data-product="${logPayload}">
            <i class="fa-solid fa-plus mr-1"></i>Add to Food Log
          </button>
        </div>
      </div>`;
  }

  #handleLogProduct(productData) {
    this.foodLogService.addEntry({ type: "product", ...productData });

    if (window.Swal) {
      window.Swal.fire({
        icon: "success",
        title: "Product Logged!",
        timer: 1200,
        showConfirmButton: false,
      });
    }

    if (this.onProductLogged) this.onProductLogged();
  }
}
// FoodLogPage
const FOODLOG_SECTIONS = ["foodlog-section"];

class FoodLogPage {
  constructor(router, foodLogService) {
    this.router = router;
    this.foodLogService = foodLogService;

    this.dateLabel = document.getElementById("foodlog-date");
    this.loggedItemsList = document.getElementById("logged-items-list");
    this.clearBtn = document.getElementById("clear-foodlog");
    this.weeklyChartContainer = document.getElementById("weekly-chart");

    this.#bindEvents();
  }

  render() {
    showOnly(FOODLOG_SECTIONS);
    this.#renderDate();
    this.#renderTotals();
    this.#renderLoggedItems();
    this.#renderWeeklyChart();
  }

  #bindEvents() {
    this.clearBtn.addEventListener("click", () => {
      if (confirm("متأكد إنك عايز تمسح كل حاجة اليوم؟")) {
        this.foodLogService.clearDate();
        this.render();
      }
    });

    document.querySelectorAll(".quick-log-btn").forEach((btn, index) => {
      btn.addEventListener("click", () => {
        if (index === 0) this.router.navigate("meals");
        if (index === 1) this.router.navigate("products");
      });
    });

    this.loggedItemsList.addEventListener("click", (e) => {
      const removeBtn = e.target.closest(".remove-entry-btn");
      if (removeBtn) {
        this.foodLogService.removeEntry(removeBtn.dataset.entryId);
        this.render();
      }
    });
  }

  #renderDate() {
    this.dateLabel.textContent = new Date().toLocaleDateString("en-US", {
      weekday: "long",
      month: "short",
      day: "numeric",
    });
  }

  #renderTotals() {
    const totals = this.foodLogService.getTotalsForDate();
    const goals = CONFIG.DAILY_GOALS;

    this.#updateProgressBar(
      "calories",
      totals.calories,
      goals.calories,
      "kcal",
    );
    this.#updateProgressBar("protein", totals.protein, goals.protein, "g");
    this.#updateProgressBar("carbs", totals.carbs, goals.carbs, "g");
    this.#updateProgressBar("fat", totals.fat, goals.fat, "g");
  }

  #updateProgressBar(macro, value, goal, unit) {
    const card = [
      ...document.querySelectorAll("#foodlog-today-section .rounded-xl"),
    ].find((el) => el.textContent.toLowerCase().includes(macro));
    if (!card) return;

    const valueLabel = card.querySelector(".text-sm.text-gray-500");
    const bar = card.querySelector("[class*='rounded-full']:not(.bg-gray-200)");

    if (valueLabel)
      valueLabel.textContent = `${roundNum(value)} / ${goal} ${unit}`;
    if (bar) bar.style.width = `${percentOf(value, goal)}%`;
  }

  #renderLoggedItems() {
    const entries = this.foodLogService.getEntriesForDate();
    const heading = document.querySelector("#foodlog-today-section h4");
    if (heading) heading.textContent = `Logged Items (${entries.length})`;

    this.clearBtn.style.display = entries.length ? "" : "none";

    if (entries.length === 0) {
      this.loggedItemsList.innerHTML = `
        <div class="text-center py-8 text-gray-500">
          <i class="fa-solid fa-utensils text-4xl mb-3 text-gray-300"></i>
          <p class="font-medium">No meals logged today</p>
          <p class="text-sm">Add meals from the Meals page or scan products</p>
        </div>`;
      return;
    }

    this.loggedItemsList.innerHTML = entries
      .map(
        (entry) => `
      <div class="flex items-center gap-3 p-3 bg-gray-50 rounded-xl">
        <img src="${entry.image || "https://via.placeholder.com/48"}" class="w-12 h-12 rounded-lg object-cover" alt="${entry.name}" />
        <div class="flex-1">
          <p class="font-semibold text-gray-900 text-sm">${entry.name}</p>
          <p class="text-xs text-gray-500">${roundNum(entry.calories)} kcal • P: ${roundNum(entry.protein)}g • C: ${roundNum(entry.carbs)}g • F: ${roundNum(entry.fat)}g</p>
        </div>
        <button class="remove-entry-btn text-red-400 hover:text-red-600 px-2" data-entry-id="${entry.id}">
          <i class="fa-solid fa-trash"></i>
        </button>
      </div>`,
      )
      .join("");
  }

  #renderWeeklyChart() {
    const weekData = this.foodLogService.getWeeklyTotals();

    if (!window.Plotly) {
      this.weeklyChartContainer.innerHTML = `<p class="text-center text-gray-400 py-10">Plotly مش محمّل.</p>`;
      return;
    }

    const trace = {
      x: weekData.map((d) => d.label),
      y: weekData.map((d) => d.calories),
      type: "bar",
      marker: { color: "#10b981" },
      name: "Calories",
    };

    window.Plotly.newPlot(
      this.weeklyChartContainer,
      [trace],
      {
        margin: { t: 20, b: 30, l: 40, r: 20 },
        yaxis: { title: "Calories" },
      },
      { responsive: true, displayModeBar: false },
    );
  }
}

class App {
  constructor() {
    this.foodLogService = new FoodLogService();

    this.router = new Router({}, "meals");

    this.mealsPage = new MealsPage(this.router);
    this.mealDetailsPage = new MealDetailsPage(
      this.router,
      this.foodLogService,
      () => this.#refreshFoodLogBadgeIfNeeded(),
    );
    this.productsPage = new ProductsPage(this.router, this.foodLogService, () =>
      this.#refreshFoodLogBadgeIfNeeded(),
    );
    this.foodLogPage = new FoodLogPage(this.router, this.foodLogService);

    this.router.routes = {
      meals: () => this.#activateRoute("meals", () => this.mealsPage.render()),
      meal: (id) =>
        this.#activateRoute("meals", () => this.mealDetailsPage.render(id)),
      products: () =>
        this.#activateRoute("products", () => this.productsPage.render()),
      foodlog: () =>
        this.#activateRoute("foodlog", () => this.foodLogPage.render()),
    };

    this.#initSidebar();
    this.#initNavLinks();
  }

  start() {
    this.router.init();
  }

  #activateRoute(navKey, renderFn) {
    this.#highlightNav(navKey);
    renderFn();
  }

  #initSidebar() {
    const sidebar = document.getElementById("sidebar");
    const overlay = document.getElementById("sidebar-overlay");
    const openBtn = document.getElementById("header-menu-btn");
    const closeBtn = document.getElementById("sidebar-close-btn");

    const open = () => {
      sidebar.classList.add("open");
      overlay.classList.add("active");
    };
    const close = () => {
      sidebar.classList.remove("open");
      overlay.classList.remove("active");
    };

    openBtn?.addEventListener("click", open);
    closeBtn?.addEventListener("click", close);
    overlay?.addEventListener("click", close);
  }

  #initNavLinks() {
    this.navLinks = Array.from(document.querySelectorAll(".nav-link"));

    const routeMap = ["meals", "products", "foodlog"]; // بنفس ترتيب الروابط في الـ HTML

    this.navLinks.forEach((link, index) => {
      link.addEventListener("click", (e) => {
        e.preventDefault();
        this.router.navigate(routeMap[index]);
      });
    });
  }

  #highlightNav(routeKey) {
    const routeMap = ["meals", "products", "foodlog"];
    const activeIndex = routeMap.indexOf(routeKey);

    this.navLinks.forEach((link, index) => {
      const isActive = index === activeIndex;
      link.classList.toggle("bg-emerald-50", isActive);
      link.classList.toggle("text-emerald-700", isActive);
      link.classList.toggle("text-gray-600", !isActive);
    });
  }

  #refreshFoodLogBadgeIfNeeded() {}
}
// بتستنى الصفحة تخلص تحميل وبعدها تبدأ كل حاجة
document.addEventListener("DOMContentLoaded", () => {
  const app = new App();
  app.start();

  const loadingOverlay = document.getElementById("app-loading-overlay");
  if (loadingOverlay) {
    setTimeout(() => {
      loadingOverlay.style.opacity = "0";
      setTimeout(() => (loadingOverlay.style.display = "none"), 500);
    }, 300);
  }
});
