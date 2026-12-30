package io.github.som401.clientportfolio.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import io.github.som401.clientportfolio.data.Limits
import java.io.File

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun FormScreen(
    draft: Draft,
    onChange: (Draft) -> Unit,
    ownTags: List<String>,
    nameMissing: Boolean,
    photo: File?,
    photoVersion: Int,
    onPhoto: () -> Unit,
    onToggleTag: (String) -> Unit,
    onAddTag: () -> Unit,
    onClose: () -> Unit,
    onSave: () -> Unit,
) {
    Column(Modifier.fillMaxSize().statusBarsPadding().imePadding()) {
        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 16.dp),
            Arrangement.spacedBy(18.dp),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(
                    Modifier.pressable(RoundedCornerShape(22.dp), Color.Transparent, onClick = onPhoto)
                        .semantics { contentDescription = if (photo != null) "Changer la photo" else "Prendre une photo" },
                ) {
                    key(photoVersion) { Face(photoOf(photo, 280), draft.name, Modifier.size(92.dp)) }
                }
                Text("Qui est-ce ?", Modifier.weight(1f).semantics { heading() }, style = Type.heading)
                RoundButton(Icons.close, "Fermer sans enregistrer", onClose, Modifier.align(Alignment.Top))
            }
            Field("Nom", "Nom et prénom", draft.name, Limits.NAME, KeyboardType.Text, KeyboardCapitalization.Words) { onChange(draft.copy(name = it)) }
            Field("Téléphone", "98 000 000", draft.phone, Limits.PHONE, KeyboardType.Phone) { onChange(draft.copy(phone = it)) }
            Field("Adresse", "Rue, ville", draft.address, Limits.ADDRESS, KeyboardType.Text, KeyboardCapitalization.Sentences) { onChange(draft.copy(address = it)) }
            Text("Mots-clés", Modifier.padding(bottom = 0.dp), style = Type.label)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                for (tag in (SUGGESTED_TAGS + ownTags + draft.tags).distinct()) {
                    val on = tag in draft.tags
                    Box(
                        Modifier.pressable(RoundedCornerShape(24.dp), if (on) Colors.green else Color(0xFFDFE4DF), Role.Checkbox) { onToggleTag(tag) }
                            .semantics { selected = on }.heightIn(min = 48.dp).padding(horizontal = 16.dp),
                        contentAlignment = Alignment.Center,
                    ) { Text(tag, color = if (on) Color.White else Color(0xFF2B342E), style = Type.label) }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Input(
                    draft.otherTag, "Autre mot-clé", "Autre mot-clé", Limits.TAG, Modifier.weight(1f),
                    KeyboardOptions(KeyboardCapitalization.Sentences, imeAction = ImeAction.Done), KeyboardActions(onDone = { onAddTag() }),
                ) { onChange(draft.copy(otherTag = it)) }
                ActionButton("Ajouter", onAddTag, color = Colors.grey, ink = Colors.ink, height = 56.dp, radius = 16.dp, style = Type.label)
            }
        }
        Column(Modifier.navigationBarsPadding().padding(horizontal = 20.dp, vertical = 12.dp)) {
            if (nameMissing) {
                Text(
                    "Écrivez le nom du client.",
                    Modifier.padding(bottom = 10.dp).semantics { liveRegion = LiveRegionMode.Assertive }, Color(0xFFA32A1C), style = Type.label,
                )
            }
            ActionButton("Enregistrer", onSave, Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun Field(
    label: String, hint: String, value: String, max: Int, type: KeyboardType,
    capitals: KeyboardCapitalization = KeyboardCapitalization.None, onChange: (String) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, style = Type.label)
        Input(value, label, hint, max, Modifier.fillMaxWidth(), KeyboardOptions(capitals, keyboardType = type, imeAction = ImeAction.Next), KeyboardActions.Default, onChange)
    }
}

@Composable
private fun Input(
    value: String, label: String, hint: String, max: Int, modifier: Modifier,
    options: KeyboardOptions, actions: KeyboardActions, onChange: (String) -> Unit,
) {
    var focused by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(16.dp)
    BasicTextField(
        value, { onChange(it.take(max)) },
        modifier.onFocusChanged { focused = it.isFocused }.semantics { contentDescription = label },
        singleLine = true, textStyle = Type.lead.copy(color = Colors.ink), cursorBrush = SolidColor(Colors.green),
        keyboardOptions = options, keyboardActions = actions,
    ) { field ->
        Box(
            Modifier.clip(shape).background(Color.White).border(if (focused) 2.dp else 1.dp, if (focused) Colors.green else Colors.line, shape)
                .heightIn(min = 56.dp).padding(horizontal = 16.dp),
            Alignment.CenterStart,
        ) {
            if (value.isEmpty()) Text(hint, color = Color(0xFF626963), style = Type.lead)
            field()
        }
    }
}
