pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "variance-compose-harness"

// Variance lists the modules each job needs: one per variant, and one per R class it stubs.
file("modules.txt").readLines().filter { it.isNotBlank() }.forEach { include(":$it") }
