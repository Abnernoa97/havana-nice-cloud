package com.havananice.cloud

internal class GoogleUploadCapacityUnavailable : Exception("Google Drive no tiene espacio suficiente. Se comprobará Drime Cloud.")

internal class UploadTargetUnavailable : Exception("La carpeta de destino fue eliminada.")
internal class UploadLoginRequired : Exception("Abre HAVANA NICE CLOUD e inicia sesión para continuar.")
