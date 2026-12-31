package io.github.som401.clientportfolio

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import io.github.som401.clientportfolio.ui.AppTheme
import io.github.som401.clientportfolio.ui.MainViewModel
import io.github.som401.clientportfolio.ui.Root

class MainActivity : ComponentActivity() {
    private val model: MainViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent { AppTheme { Root(model) } }
    }
}
