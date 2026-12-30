package com.havananice.cloud

import android.content.Context
import android.graphics.Color
import android.text.InputFilter
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** A native access form, not a second browser surface. The password is
 * never saved in the view hierarchy or passed to an Intent. */
internal class NativeEnrollmentView(context:Context,hasCredential:Boolean,disabled:Boolean,message:String?,
    onSubmit:(CharArray?)->Unit,onCloud:()->Unit):ScrollView(context) {
    private val password:EditText?
    init{
        isFillViewport=true
        setBackgroundColor(Color.WHITE)
        val box=LinearLayout(context).apply{
            orientation=LinearLayout.VERTICAL
            gravity=Gravity.CENTER
            val pad=(24*resources.displayMetrics.density).toInt()
            setPadding(pad,pad,pad,pad)
        }
        addView(box,android.widget.FrameLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT,LinearLayout.LayoutParams.WRAP_CONTENT))
        box.addView(TextView(context).apply{
            text="HAVANA CLOUD";textSize=26f;gravity=Gravity.CENTER;setTextColor(Color.rgb(32,36,34))
        })
        box.addView(TextView(context).apply{
            text=message?:when{
                disabled->"El almacenamiento local está desactivado."
                hasCredential->"Recupera tu biblioteca guardada. No necesitas volver a introducir la contraseña."
                else->"Acceso privado a tu almacenamiento local. La primera autorización requiere conexión."
            }
            textSize=16f;gravity=Gravity.CENTER;setTextColor(Color.rgb(80,85,82))
            setPadding(0,24,0,24)
        })
        password=if(!hasCredential&&!disabled)EditText(context).apply{
            hint="Contraseña";contentDescription="Contraseña"
            inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            filters=arrayOf(InputFilter.LengthFilter(1024));setSingleLine(true)
            isSaveEnabled=false
            if(android.os.Build.VERSION.SDK_INT>=26)importantForAutofill=View.IMPORTANT_FOR_AUTOFILL_NO
            box.addView(this,LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT,LinearLayout.LayoutParams.WRAP_CONTENT))
        }else null
        if(!disabled)box.addView(Button(context).apply{
            text=if(hasCredential)"Recuperar biblioteca" else "Entrar"
            isAllCaps=false
            setOnClickListener{
                val input=password?.text
                if(input!=null&&input.isEmpty()){password?.error="Introduce tu contraseña";return@setOnClickListener}
                val buffer=input?.let{chars->CharArray(chars.length){chars[it]}}
                clearPassword()
                onSubmit(buffer)
            }
        },LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT,LinearLayout.LayoutParams.WRAP_CONTENT))
        box.addView(Button(context).apply{
            text="Volver a la nube";isAllCaps=false
            setOnClickListener{clearPassword();onCloud()}
        },LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT,LinearLayout.LayoutParams.WRAP_CONTENT))
    }
    fun clearPassword(){password?.text?.clear()}
}
