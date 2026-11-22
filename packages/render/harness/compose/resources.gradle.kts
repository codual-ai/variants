plugins {
    id("com.android.library")
}

android {
    // The package of the R class the screen imports; Variance writes it with the placeholder resources.
    namespace = file("namespace.txt").readText().trim()
    compileSdk = 36
    defaultConfig { minSdk = 26 }
}
