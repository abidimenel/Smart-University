variable "do_token" {
  description = "DigitalOcean API token"
  type        = string
  sensitive   = true
}

variable "ssh_key_fingerprint" {
  description = "SSH key fingerprint registered in DigitalOcean"
  type        = string
}

variable "region" {
  default = "fra1"
}

variable "spaces_bucket_name" {
  default = "smart-timetable-uploads"
}
