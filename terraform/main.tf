terraform {
  required_providers {
    digitalocean = {
      source  = "digitalocean/digitalocean"
      version = "~> 2.40"
    }
  }
}

# shortcut: local Terraform state for portfolio simplicity; add Spaces backend block for team state
provider "digitalocean" {
  token = var.do_token
}

resource "digitalocean_droplet" "app" {
  name   = "smart-timetable-prod"
  region = var.region
  size   = "s-1vcpu-2gb"
  image  = "ubuntu-24-04-x64"
  ssh_keys = [var.ssh_key_fingerprint]

  user_data = <<-EOF
    #!/bin/bash
    apt-get update && apt-get install -y docker.io docker-compose-v2
    systemctl enable --now docker
    mkdir -p /opt/smart-timetable
  EOF
}

resource "digitalocean_firewall" "app_fw" {
  name        = "smart-timetable-fw"
  droplet_ids = [digitalocean_droplet.app.id]

  inbound_rule {
    protocol         = "tcp"
    port_range       = "22"
    source_addresses = ["0.0.0.0/0", "::/0"]
  }
  inbound_rule {
    protocol         = "tcp"
    port_range       = "80"
    source_addresses = ["0.0.0.0/0", "::/0"]
  }
  inbound_rule {
    protocol         = "tcp"
    port_range       = "443"
    source_addresses = ["0.0.0.0/0", "::/0"]
  }
  outbound_rule {
    protocol              = "tcp"
    port_range            = "1-65535"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
  outbound_rule {
    protocol              = "udp"
    port_range            = "1-65535"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
}

resource "digitalocean_database_cluster" "postgres" {
  name       = "smart-timetable-db"
  engine     = "pg"
  version    = "16"
  size       = "db-s-1vcpu-1gb"
  region     = var.region
  node_count = 1
}

resource "digitalocean_spaces_bucket" "uploads" {
  name   = var.spaces_bucket_name
  region = var.region
  acl    = "private"
}

output "droplet_ip" {
  value = digitalocean_droplet.app.ipv4_address
}

output "postgres_uri" {
  value     = digitalocean_database_cluster.postgres.uri
  sensitive = true
}
